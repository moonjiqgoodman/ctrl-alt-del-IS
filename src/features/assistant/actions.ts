"use server";

import { z } from "zod";

import { getCurrentDbUser } from "@/lib/current-user";

import { parseChange, type ToolChange } from "./change-intent";
import { previewChange } from "./changes";
import { buildExampleGroups, type ExampleGroup } from "./examples";
import { understand } from "./ilmu";
import { parseIntent } from "./intent";
import { exampleValues } from "./queries";
import { type AssistantReply, runIntent } from "./registry";
import { pendingStore, requireSupervisorSession } from "./supervisor";

const messageSchema = z.string().trim().min(1).max(200);

// Protects the API balance. Held in memory, so it resets when the server restarts.
const AI_CALLS_PER_MINUTE = 20;
const recentCalls = new Map<string, number[]>();

function allowAiCall(userId: string): boolean {
  const now = Date.now();
  const calls = (recentCalls.get(userId) ?? []).filter((time) => now - time < 60_000);
  const allowed = calls.length < AI_CALLS_PER_MINUTE;
  if (allowed) calls.push(now);
  recentCalls.set(userId, calls);
  return allowed;
}

export interface ChangeCard {
  id: string;
  title: string;
  lines: string[];
}

export type AssistantAnswer = AssistantReply & { source?: "ilmu" | "rules"; card?: ChangeCard };

// Prepares a change for confirmation. Nothing is written to the database here.
async function propose(change: ToolChange): Promise<AssistantAnswer> {
  const supervisor = await requireSupervisorSession();
  if ("error" in supervisor) return { text: supervisor.error, suggestions: [] };
  const preview = await previewChange(change);
  if (!preview.ok) return { text: preview.error, suggestions: [] };
  const id = pendingStore().add(supervisor.id, preview.plan);
  return {
    text: "Please review this change. Nothing has been saved yet.",
    suggestions: [],
    card: { id, title: preview.title, lines: preview.lines },
  };
}

export async function askAssistant(message: string): Promise<AssistantAnswer> {
  const parsed = messageSchema.safeParse(message);
  if (!parsed.success) {
    return { text: "Please type a question of up to 200 characters.", suggestions: [] };
  }
  const user = await getCurrentDbUser();
  if (!user) {
    return { text: "Your session has ended. Please sign in again.", suggestions: [] };
  }

  try {
    // Clearly worded change commands are matched by the rules, without calling the AI.
    const command = parseChange(parsed.data);
    if (command && "change" in command) return { ...(await propose(command.change)), source: "rules" };
    if (command && !command.unclear) return { text: command.refused, suggestions: [], source: "rules" };

    const fromAi = allowAiCall(user.id)
      ? await understand(parsed.data, { apiKey: process.env.ILMU_API_KEY, model: process.env.ILMU_MODEL })
      : null;
    if (fromAi?.tool === "tool_change") return { ...(await propose(fromAi.change)), source: "ilmu" };
    if (!fromAi && command) return { text: command.refused, suggestions: [], source: "rules" };
    const reply = await runIntent(fromAi ?? parseIntent(parsed.data));
    return { ...reply, source: fromAi ? "ilmu" : "rules" };
  } catch (err) {
    console.error("askAssistant error:", err);
    return { text: "I couldn't read the database just now. Please try again.", suggestions: [] };
  }
}

export async function getAssistantExamples(): Promise<ExampleGroup[]> {
  const user = await getCurrentDbUser();
  if (!user) return buildExampleGroups();
  try {
    return buildExampleGroups(await exampleValues(), user.role === "site_supervisor");
  } catch (err) {
    console.error("getAssistantExamples error:", err);
    return buildExampleGroups();
  }
}
