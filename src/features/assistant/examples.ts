// Example questions shown in the chat. No imports, so the unit test can load this file directly.

export interface ExampleGroup {
  label: string;
  questions: string[];
}

export interface ExampleValues {
  toolCode?: string | null;
  dispatchCode?: string | null;
  siteName?: string | null;
  historyCode?: string | null;
}

export function buildExampleGroups(values: ExampleValues = {}): ExampleGroup[] {
  const toolCode = values.toolCode || "TL-001";
  const dispatchCode = values.dispatchCode || "OUT-2026-001";
  const siteName = values.siteName || "Penang";
  const historyCode = values.historyCode || "TL-003";

  return [
    { label: "Tools", questions: [`Where is ${toolCode}?`, "What tools are available?", "Which tools are out?"] },
    { label: "Dispatches", questions: [`Status of ${dispatchCode}`, "Show overdue dispatches"] },
    { label: "Sites", questions: ["Which sites are incomplete?", `Is ${siteName} complete?`] },
    { label: "Activity", questions: ["Show recent activity", `History of ${historyCode}`] },
  ];
}
