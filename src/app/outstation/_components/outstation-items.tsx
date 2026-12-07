"use client";

import { format, parseISO } from "date-fns";
import { Check, Minus, Plus, Trash2 } from "lucide-react";
import { Controller, useFieldArray, useFormContext, useWatch } from "react-hook-form";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

import type { OutstationFormValues, OutstationOutstandingTrip, OutstationToolOption } from "./data";

function formatDue(iso: string) {
  const date = parseISO(iso);
  return Number.isNaN(date.getTime()) ? iso : format(date, "d MMM");
}

/** "Out with OUT-2026-001, due 4 Dec" (+ "and 1 more" when several trips hold units) */
function describeOutstanding(trips: OutstationOutstandingTrip[]) {
  if (trips.length === 0) return null;
  const [first, ...rest] = trips;
  const base = `${first.qty} out with ${first.dispatchCode}, due ${formatDue(first.expectedReturnDate)}`;
  return rest.length > 0 ? `${base} +${rest.length} more` : base;
}

export function OutstationItems({ tools }: { tools: OutstationToolOption[] }) {
  const { control, register } = useFormContext<OutstationFormValues>();
  const { append, fields, remove } = useFieldArray({
    control,
    name: "items",
    keyName: "fieldKey",
  });
  const items = useWatch({ control, name: "items" }) ?? [];

  function isToolTicked(toolId: string) {
    return items.some((item) => item.toolId === toolId);
  }

  function toggleToolTick(tool: OutstationToolOption, checked: boolean) {
    const existingIndex = items.findIndex((item) => item.toolId === tool.id);
    if (checked) {
      if (existingIndex === -1 && tool.availableQty > 0) {
        append({
          id: `disp-${tool.id}-${Date.now()}`,
          toolId: tool.id,
          name: tool.name,
          assetCode: tool.assetCode,
          category: tool.category,
          quantity: 1,
          availableQty: tool.availableQty,
          isSerialized: tool.isSerialized,
          notes: "",
        });
      }
    } else if (existingIndex !== -1) {
      remove(existingIndex);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium tracking-tight">Tick Tools from Inventory</h2>
        <span className="text-muted-foreground text-xs tabular-nums">{fields.length} selected</span>
      </div>

      <div className="divide-y rounded-lg border">
        {tools.map((tool) => {
          const ticked = isToolTicked(tool.id);
          const outOfStock = tool.availableQty <= 0;
          const outstandingText = describeOutstanding(tool.outstanding);

          return (
            <div
              key={tool.id}
              data-disabled={outOfStock}
              className="hover:bg-muted/40 flex items-center gap-3 px-3 py-2 text-sm data-[disabled=true]:cursor-not-allowed"
            >
              <Checkbox
                checked={ticked}
                disabled={outOfStock}
                onCheckedChange={(val) => toggleToolTick(tool, !!val)}
                aria-label={`Tick ${tool.name}`}
              />
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => toggleToolTick(tool, !ticked)}
                className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left disabled:cursor-not-allowed"
              >
                <div className="min-w-0 data-[dim=true]:opacity-60" data-dim={outOfStock}>
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{tool.name}</span>
                    <span className="text-muted-foreground font-mono text-xs">{tool.assetCode}</span>
                    {!tool.isSerialized && (
                      <Badge variant="outline" className="text-[10px]">
                        Bulk
                      </Badge>
                    )}
                  </div>
                  <div className="text-muted-foreground text-xs">{tool.category}</div>
                  {outstandingText && (
                    <div className="text-xs text-amber-600 dark:text-amber-400">{outstandingText}</div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={outOfStock ? "destructive" : "secondary"} className="tabular-nums">
                    {tool.availableQty} / {tool.totalQty} avail
                  </Badge>
                  {ticked && <Check className="text-primary size-4" />}
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {fields.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="text-muted-foreground hidden items-center gap-2 px-1 text-xs font-medium md:grid md:grid-cols-[minmax(0,1fr)_112px_minmax(0,1fr)_32px]">
            <span>Selected Tool (DB)</span>
            <span className="text-center">Qty Out</span>
            <span>Audit Notes</span>
            <span />
          </div>

          <div className="flex flex-col gap-2">
            {fields.map((field, index) => {
              const currentItem = items[index] ?? field;
              const maxQty = Math.max(1, currentItem.availableQty ?? 1);

              return (
                <div
                  key={field.id}
                  className="grid grid-cols-[minmax(0,1fr)_112px_32px] items-center gap-2 md:grid-cols-[minmax(0,1fr)_112px_minmax(0,1fr)_32px]"
                >
                  <div className="bg-muted/30 flex h-9 min-w-0 items-center justify-between gap-2 rounded-md border px-3 text-sm max-md:col-span-3">
                    <span className="truncate font-medium">{currentItem.name}</span>
                    <span className="text-muted-foreground shrink-0 font-mono text-xs">{currentItem.assetCode}</span>
                  </div>

                  {currentItem.isSerialized ? (
                    <div
                      className="text-muted-foreground flex h-9 items-center justify-center rounded-md border text-sm tabular-nums"
                      title="Single serialized unit"
                    >
                      1
                    </div>
                  ) : (
                    <Controller
                      control={control}
                      name={`items.${index}.quantity` as const}
                      render={({ field: qtyField }) => {
                        const qty = Number(qtyField.value) || 1;
                        const clamp = (n: number) => Math.min(maxQty, Math.max(1, Math.floor(n) || 1));
                        return (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label={`Decrease quantity for ${currentItem.name}`}
                              disabled={qty <= 1}
                              onClick={() => qtyField.onChange(clamp(qty - 1))}
                            >
                              <Minus />
                            </Button>
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={maxQty}
                              step={1}
                              className="px-1 text-center text-sm tabular-nums"
                              aria-label={`Quantity for ${currentItem.name}`}
                              value={qtyField.value ?? 1}
                              onChange={(e) => qtyField.onChange(e.target.value === "" ? "" : clamp(Number(e.target.value)))}
                              onBlur={() => qtyField.onChange(clamp(qty))}
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label={`Increase quantity for ${currentItem.name}`}
                              disabled={qty >= maxQty}
                              onClick={() => qtyField.onChange(clamp(qty + 1))}
                            >
                              <Plus />
                            </Button>
                          </div>
                        );
                      }}
                    />
                  )}

                  <Input
                    className="col-span-2 text-sm md:col-span-1"
                    placeholder="Notes (optional)"
                    aria-label={`Notes for ${currentItem.name}`}
                    {...register(`items.${index}.notes` as const)}
                  />

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${currentItem.name}`}
                    onClick={() => remove(index)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
