// Example questions shown in the chat. No imports, so the unit test can load this file directly.

export interface ExampleGroup {
  label: string;
  questions: string[];
  /** Put the text in the input box for editing instead of sending it. */
  fillOnly?: boolean;
}

export interface ExampleValues {
  toolCode?: string | null;
  dispatchCode?: string | null;
  siteName?: string | null;
  historyCode?: string | null;
}

const CHANGE_EXAMPLES: ExampleGroup = {
  label: "Make a change (you confirm before it saves)",
  fillOnly: true,
  questions: [
    "Add tool Cable Tester, quantity 3, category Testing & Meters",
    "Mark TL-002 as maintenance",
    "Set location of TL-002 to Van 2",
    "Change quantity of TL-003 to 12",
    "Retire TL-002",
    "Restore TL-002",
  ],
};

export function buildExampleGroups(values: ExampleValues = {}, canChange = false): ExampleGroup[] {
  const toolCode = values.toolCode || "TL-001";
  const dispatchCode = values.dispatchCode || "OUT-2026-001";
  const siteName = values.siteName || "Penang";
  const historyCode = values.historyCode || "TL-003";

  const groups: ExampleGroup[] = [
    { label: "Tools", questions: [`Where is ${toolCode}?`, "What tools are available?", "Which tools are out?"] },
    { label: "Dispatches", questions: [`Status of ${dispatchCode}`, "Show overdue dispatches"] },
    { label: "Sites", questions: ["Which sites are incomplete?", `Is ${siteName} complete?`] },
    { label: "Activity", questions: ["Show recent activity", `History of ${historyCode}`] },
  ];
  return canChange ? [...groups, CHANGE_EXAMPLES] : groups;
}
