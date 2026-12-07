"use server";

import { z } from "zod";

import { getCurrentDbUser } from "@/lib/current-user";

import { buildExampleGroups, type ExampleGroup } from "./examples";
import { understand } from "./ilmu";
import { parseIntent } from "./intent";
import { exampleValues } from "./queries";
import { type AssistantReply, runIntent } from "./registry";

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

export type AssistantAnswer = AssistantReply & { source?: "ilmu" | "rules" };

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
    const fromAi = allowAiCall(user.id)
      ? await understand(parsed.data, { apiKey: process.env.ILMU_API_KEY, model: process.env.ILMU_MODEL })
      : null;
    const reply = await runIntent(fromAi ?? parseIntent(parsed.data));
    return { ...reply, source: fromAi ? "ilmu" : "rules" };
  } catch (err) {
    console.error("askAssistant error:", err);
    return { text: "I couldn't read the database just now. Please try again.", suggestions: [] };
  }
}

export async function getAssistantExamples(): Promise<ExampleGroup[]> {
  if (!(await getCurrentDbUser())) return buildExampleGroups();
  try {
    return buildExampleGroups(await exampleValues());
  } catch (err) {
    console.error("getAssistantExamples error:", err);
    return buildExampleGroups();
  }
}
