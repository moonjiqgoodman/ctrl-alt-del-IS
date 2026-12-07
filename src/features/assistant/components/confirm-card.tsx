"use client";

import { useState } from "react";

import { ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";

import type { ChangeCard } from "../actions";
import { cancelChange, confirmChange } from "../change-actions";

type Stage = "review" | "again" | "saved" | "failed" | "cancelled";

export function ConfirmCard({ card, onResult }: Readonly<{ card: ChangeCard; onResult: (message: string) => void }>) {
  const [stage, setStage] = useState<Stage>("review");
  const [busy, setBusy] = useState(false);
  const open = stage === "review" || stage === "again";

  async function confirm() {
    setBusy(true);
    try {
      const result = await confirmChange(card.id, stage === "again" ? 2 : 1);
      if (result.state === "again") {
        setStage("again");
      } else {
        setStage(result.state === "done" ? "saved" : "failed");
        onResult(result.message);
      }
    } catch {
      setStage("failed");
      onResult("I couldn't reach the server. Check the tool before trying again.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setStage("cancelled");
    onResult("Cancelled. Nothing was saved.");
    await cancelChange(card.id).catch(() => {});
  }

  return (
    <div className="bg-card text-card-foreground w-full rounded-xl border p-3 text-sm shadow-sm">
      <p className="flex items-center gap-2 font-semibold">
        <ShieldAlert className="size-4 shrink-0" />
        {card.title}
      </p>
      <ul className="text-muted-foreground mt-2 space-y-0.5 text-xs">
        {card.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {open ? (
        <>
          <p className="mt-3 text-xs font-medium">
            {stage === "again" ? "Are you sure? This will update the database." : "Do you want to make this change?"}
          </p>
          <div className="mt-2 flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={stage === "again" ? "destructive" : "default"}
              disabled={busy}
              onClick={confirm}
            >
              {stage === "again" ? "Yes, apply" : "Confirm"}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <p className="mt-3 text-xs font-medium">
          {{ saved: "Saved", failed: "Not saved", cancelled: "Cancelled" }[stage]}
        </p>
      )}
    </div>
  );
}
