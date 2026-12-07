const STATUS_LABELS: Record<string, string> = {
  available: "Available",
  partial_out: "Partly out",
  on_outstation: "On outstation",
  maintenance: "In maintenance",
  missing: "Missing",
  draft: "Draft",
  checked_out: "Checked out",
  partially_returned: "Partially returned",
  completed: "Completed",
  overdue: "Overdue",
  good: "Good",
  fair: "Fair",
  damaged: "Damaged",
  retired: "Retired",
  complete: "Complete",
  incomplete: "Incomplete",
  checkout: "Checked out",
  return_ok: "Returned in good order",
  return_damaged: "Returned damaged",
  reported_missing: "Reported missing",
  spot_audit: "Spot audit",
};

// Unknown or blank database values are shown as they are rather than hidden.
export function label(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "Not set";
  return STATUS_LABELS[raw.toLowerCase()] ?? raw;
}

export function formatDate(value: unknown): string {
  if (!value) return "not set";
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function person(name: unknown, id: unknown): string {
  if (name) return String(name);
  return id ? `unknown user #${String(id)}` : "not assigned";
}

export function bulletList(lines: string[], limit = 10): string {
  const shown = lines.slice(0, limit).map((line) => `• ${line}`);
  if (lines.length > limit) shown.push(`…and ${lines.length - limit} more.`);
  return shown.join("\n");
}
