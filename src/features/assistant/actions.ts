"use server";

import { z } from "zod";

import { getCurrentDbUser } from "@/lib/current-user";

import { buildExampleGroups, type ExampleGroup } from "./examples";
import { parseIntent } from "./intent";
import { exampleValues } from "./queries";
import { type AssistantReply, runIntent } from "./registry";

const messageSchema = z.string().trim().min(1).max(200);

export async function askAssistant(message: string): Promise<AssistantReply> {
  const parsed = messageSchema.safeParse(message);
  if (!parsed.success) {
    return { text: "Please type a question of up to 200 characters.", suggestions: [] };
  }
  if (!(await getCurrentDbUser())) {
    return { text: "Your session has ended. Please sign in again.", suggestions: [] };
  }

  try {
    return await runIntent(parseIntent(parsed.data));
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
