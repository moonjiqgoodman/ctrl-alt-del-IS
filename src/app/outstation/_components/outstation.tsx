"use client";

import * as React from "react";

import { CheckSquare, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";

import { FormProvider, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

import { confirmDispatchAction } from "../actions";
import {
  createDefaultOutstationValues,
  getDispatchIssues,
  getTotalDispatchedUnits,
  getTripDays,
  type OutstationFormValues,
  type OutstationSiteOption,
  type OutstationToolOption,
  type OutstationUserOption,
} from "./data";
import { OutstationForm } from "./outstation-form";
import { OutstationPreview } from "./outstation-preview";

export function Outstation({
  initialTools,
  initialSites,
  users,
  nextDispatchCode,
}: {
  initialTools: OutstationToolOption[];
  initialSites: OutstationSiteOption[];
  users: OutstationUserOption[];
  nextDispatchCode: string;
}) {
  const [sites, setSites] = React.useState<OutstationSiteOption[]>(initialSites);
  const [submitting, setSubmitting] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const router = useRouter();

  const defaultValues = React.useMemo(
    () => createDefaultOutstationValues({ nextDispatchCode, sites: initialSites, users }),
    [nextDispatchCode, initialSites, users],
  );

  const form = useForm<OutstationFormValues>({
    defaultValues,
  });

  const dispatchData = useWatch({ control: form.control }) as OutstationFormValues;

  const issues = getDispatchIssues(dispatchData ?? {});
  const totalUnits = getTotalDispatchedUnits(dispatchData);
  const tripDays = getTripDays(dispatchData);
  const pic = users.find((u) => u.id === dispatchData.picUserId);

  function handleSiteAdded(newSite: OutstationSiteOption) {
    setSites((prev) => {
      const exists = prev.some((s) => s.id === newSite.id || s.siteName === newSite.siteName);
      return exists ? prev.map((s) => (s.id === newSite.id ? newSite : s)) : [newSite, ...prev];
    });
  }

  async function handleConfirmDispatch() {
    if (getDispatchIssues(form.getValues()).length > 0) return;
    setSubmitting(true);
    const res = await confirmDispatchAction(form.getValues());
    setSubmitting(false);
    setConfirmOpen(false);

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    toast.success(`Dispatch ${res.dispatchCode} recorded and stock updated.`);
    form.reset(createDefaultOutstationValues({ nextDispatchCode: res.nextDispatchCode, sites, users }));
    router.refresh(); // reload stock levels and "out with" info
  }

  return (
    <FormProvider {...form}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex flex-col gap-1">
            <h1 className="text-3xl leading-none font-medium tracking-tight">Outstation Dispatch</h1>
            <p className="text-muted-foreground text-sm">
              Tick tools from inventory, assign destination site and PIC, preview slip, and confirm checkout.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={() => form.reset(defaultValues)}>
              <RotateCcw data-icon="inline-start" />
              Reset
            </Button>
            <Button
              type="button"
              disabled={submitting || issues.length > 0}
              onClick={() => setConfirmOpen(true)}
            >
              <CheckSquare data-icon="inline-start" />
              {submitting ? "Confirming..." : "Confirm Dispatch"}
            </Button>
          </div>
        </div>

        {issues.length > 0 && (
          <p className="text-xs text-amber-600 dark:text-amber-400" role="status">
            To confirm: {issues.join(" · ")}
          </p>
        )}

        <AlertDialog open={confirmOpen} onOpenChange={(open) => !submitting && setConfirmOpen(open)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirm dispatch {dispatchData.dispatchCode}?</AlertDialogTitle>
              <AlertDialogDescription>
                This checks the tools out and reduces stock. Please review before continuing.
              </AlertDialogDescription>
            </AlertDialogHeader>

            <div className="flex flex-col gap-3 text-sm">
              <p>
                <span className="font-medium tabular-nums">
                  {dispatchData.items?.length ?? 0} {(dispatchData.items?.length ?? 0) === 1 ? "tool" : "tools"},{" "}
                  {totalUnits} {totalUnits === 1 ? "unit" : "units"}
                </span>{" "}
                to <span className="font-medium">{dispatchData.destinationSite}</span>
                {pic ? (
                  <>
                    , PIC <span className="font-medium">{pic.name}</span>
                  </>
                ) : null}
                .
              </p>
              <p className="text-muted-foreground">
                {dispatchData.departDate} to {dispatchData.expectedReturnDate}
                {tripDays !== null ? ` (${tripDays} ${tripDays === 1 ? "day" : "days"})` : ""}
              </p>
              <ul className="divide-y rounded-md border text-xs">
                {(dispatchData.items ?? []).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                    <span className="truncate">
                      {item.name} <span className="text-muted-foreground font-mono">{item.assetCode}</span>
                    </span>
                    <span className="font-medium tabular-nums">× {item.quantity}</span>
                  </li>
                ))}
              </ul>
            </div>

            <AlertDialogFooter>
              <AlertDialogCancel disabled={submitting}>Go back</AlertDialogCancel>
              <AlertDialogAction
                disabled={submitting}
                onClick={(event) => {
                  event.preventDefault();
                  void handleConfirmDispatch();
                }}
              >
                {submitting ? "Confirming..." : "Confirm & check out"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <form className="grid gap-5 xl:grid-cols-2" noValidate onSubmit={(event) => event.preventDefault()}>
          <OutstationForm sites={sites} users={users} tools={initialTools} onSiteAdded={handleSiteAdded} />
          <OutstationPreview dispatchData={dispatchData} users={users} />
        </form>
      </div>
    </FormProvider>
  );
}
