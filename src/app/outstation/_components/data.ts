import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";

export interface OutstationOutstandingTrip {
  dispatchCode: string;
  expectedReturnDate: string;
  qty: number;
}

export interface OutstationToolOption {
  id: string;
  name: string;
  assetCode: string;
  category: string;
  availableQty: number;
  totalQty: number;
  /** false = bulk item (e.g. 10 crimping kits) where the user chooses a quantity */
  isSerialized: boolean;
  /** Open dispatches currently holding units of this tool, soonest return first */
  outstanding: OutstationOutstandingTrip[];
}

export interface OutstationUserOption {
  id: number;
  name: string;
  email: string;
  role: string;
}

export interface OutstationSiteOption {
  id: string;
  siteName: string;
  address: string;
  defaultPicUserId: number | null;
  picName: string;
  picEmail: string;
}

export interface OutstationDispatchItem {
  id: string;
  toolId: string;
  name: string;
  assetCode: string;
  category: string;
  quantity: number;
  availableQty: number;
  isSerialized: boolean;
  notes?: string;
}

export const OUTSTATION_PAPER_WIDTH = 816;
export const OUTSTATION_PAPER_HEIGHT = 1056;
export const OUTSTATION_PAPER_SCALE = 0.6;

export interface OutstationFormValues {
  dispatchCode: string;
  projectName: string;
  destinationSite: string;
  siteAddress: string;
  picUserId: number | null;
  approvedByUserId: number | null;
  departDate: string;
  expectedReturnDate: string;
  remarks: string;
  items: OutstationDispatchItem[];
}

export function createDefaultOutstationValues(params: {
  nextDispatchCode?: string;
  sites: OutstationSiteOption[];
  users: OutstationUserOption[];
}): OutstationFormValues {
  const today = new Date();
  const firstSite = params.sites[0];
  const defaultPic =
    (firstSite?.defaultPicUserId ? params.users.find((u) => u.id === firstSite.defaultPicUserId) : undefined) ??
    params.users.find((u) => u.role === "technician") ??
    params.users[0];
  const approver = params.users.find((u) => u.role === "storekeeper" || u.role === "admin");

  return {
    dispatchCode: params.nextDispatchCode ?? `OUT-${format(today, "yyyyMMdd")}-01`,
    projectName: "",
    destinationSite: firstSite?.siteName ?? "",
    siteAddress: firstSite?.address ?? "",
    picUserId: defaultPic?.id ?? null,
    approvedByUserId: approver?.id ?? null,
    departDate: format(today, "yyyy-MM-dd"),
    expectedReturnDate: format(addDays(today, 3), "yyyy-MM-dd"),
    remarks: "",
    items: [],
  };
}

export function getTotalDispatchedUnits(form: OutstationFormValues) {
  return (form.items ?? []).reduce((sum, item) => {
    const qty = Number.isFinite(item.quantity) ? item.quantity : 0;
    return sum + Math.max(0, qty);
  }, 0);
}

export function getTripDays(form: Pick<OutstationFormValues, "departDate" | "expectedReturnDate">) {
  const start = parseISO(form.departDate);
  const end = parseISO(form.expectedReturnDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return differenceInCalendarDays(end, start);
}

/** Things that must be fixed before the dispatch can be confirmed. Empty array = good to go. */
export function getDispatchIssues(form: Partial<OutstationFormValues>): string[] {
  const issues: string[] = [];
  const items = form.items ?? [];

  if (!form.projectName?.trim()) issues.push("Enter a project name");
  if (!form.destinationSite?.trim()) issues.push("Choose a destination site");
  if (!form.picUserId) issues.push("Choose a PIC");
  if (items.length === 0) issues.push("Tick at least one tool");

  const days = getTripDays({ departDate: form.departDate ?? "", expectedReturnDate: form.expectedReturnDate ?? "" });
  if (days !== null && days < 0) issues.push("Expected return is before the depart date");

  for (const item of items) {
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1) issues.push(`${item.name}: quantity must be at least 1`);
    else if (qty > item.availableQty) issues.push(`${item.name}: only ${item.availableQty} available`);
  }
  return issues;
}
