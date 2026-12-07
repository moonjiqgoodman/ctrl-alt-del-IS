import {
  getTotalDispatchedUnits,
  getTripDays,
  OUTSTATION_PAPER_HEIGHT,
  OUTSTATION_PAPER_WIDTH,
  type OutstationFormValues,
  type OutstationUserOption,
} from "./data";

export function OutstationPaper({
  dispatchData,
  users,
}: {
  dispatchData: OutstationFormValues;
  users: OutstationUserOption[];
}) {
  const items = dispatchData.items ?? [];
  const totalUnits = getTotalDispatchedUnits(dispatchData);
  const tripDays = getTripDays(dispatchData);
  const pic = users.find((u) => u.id === dispatchData.picUserId);
  const approver = users.find((u) => u.id === dispatchData.approvedByUserId);

  return (
    <div
      style={{ width: OUTSTATION_PAPER_WIDTH, minHeight: OUTSTATION_PAPER_HEIGHT }}
      className="flex flex-col justify-between bg-white p-10 text-neutral-900 shadow-sm"
    >
      <div className="flex flex-col gap-8">
        <div className="flex items-start justify-between border-b pb-6">
          <div>
            <p className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">
              Outstation Tool Dispatch Slip
            </p>
            <h3 className="mt-1 text-2xl font-semibold">{dispatchData.projectName || "Untitled Outstation Trip"}</h3>
            <p className="text-xs text-neutral-600">Destination: {dispatchData.destinationSite || "—"}</p>
          </div>
          <div className="text-right text-xs">
            <div className="font-mono text-sm font-semibold">{dispatchData.dispatchCode}</div>
            <div className="mt-1 text-neutral-600">Depart: {dispatchData.departDate}</div>
            <div className="text-neutral-600">Expected Return: {dispatchData.expectedReturnDate}</div>
            {tripDays !== null && tripDays >= 0 && (
              <div className="text-neutral-600">
                Duration: {tripDays} {tripDays === 1 ? "day" : "days"}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 text-xs">
          <div className="rounded-lg border p-3.5">
            <div className="font-semibold text-neutral-500 uppercase">Outstation Site</div>
            <div className="mt-1 font-medium">{dispatchData.destinationSite || "—"}</div>
            {dispatchData.siteAddress && <div className="mt-0.5 text-neutral-600">{dispatchData.siteAddress}</div>}
            {dispatchData.remarks && <div className="mt-1 text-neutral-600">Remarks: {dispatchData.remarks}</div>}
          </div>

          <div className="rounded-lg border p-3.5">
            <div className="font-semibold text-neutral-500 uppercase">Personnel</div>
            <div className="mt-1 font-medium">PIC: {pic ? pic.name : "—"}</div>
            {pic?.email && <div className="text-neutral-600">{pic.email}</div>}
            <div className="mt-1 text-neutral-600">Approved By: {approver ? approver.name : "Pending"}</div>
          </div>
        </div>

        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b text-neutral-500">
              <th className="py-2 font-medium">Asset Code</th>
              <th className="py-2 font-medium">Tool</th>
              <th className="py-2 font-medium">Audit Notes</th>
              <th className="py-2 text-right font-medium">Qty Out</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="py-2.5 font-mono">{item.assetCode}</td>
                <td className="py-2.5 font-medium">{item.name}</td>
                <td className="py-2.5 text-neutral-600">{item.notes || "—"}</td>
                <td className="py-2.5 text-right font-semibold tabular-nums">{item.quantity ?? 0}</td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="py-6 text-center text-neutral-500">
                  No tools ticked for this outstation trip yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="border-t pt-6 text-xs">
        <div className="flex justify-between font-medium">
          <span>Total Tools: {items.length}</span>
          <span className="tabular-nums">Total Units Out: {totalUnits}</span>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-8 text-neutral-600">
          <div className="border-t pt-2">Approver / Storekeeper ({approver?.name ?? "Sign"})</div>
          <div className="border-t pt-2">PIC ({pic?.name ?? "Sign"})</div>
        </div>
      </div>
    </div>
  );
}
