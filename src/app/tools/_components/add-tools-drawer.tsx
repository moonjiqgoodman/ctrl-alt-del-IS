"use client";

import { useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { PackagePlus, X } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

import { createTool } from "./actions";

export interface ToolCategoryOption {
  id: number;
  name: string;
}

const addToolSchema = z.object({
  name: z.string().trim().min(1, "Enter a tool name.").max(120),
  sku: z
    .string()
    .trim()
    .min(1, "Enter a tool code / SKU.")
    .max(50)
    .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, hyphens, or underscores."),
  categoryId: z.string().min(1, "Select a category."),
  totalQty: z.string().min(1, "Enter total quantity.").regex(/^\d+$/, "Enter a whole number."),
  availableQty: z.string().min(1, "Enter available quantity.").regex(/^\d+$/, "Enter a whole number."),
  location: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(2000).optional(),
});

type AddToolFormValues = z.infer<typeof addToolSchema>;

export function AddProductDrawer({
  categories,
  onCreated,
}: {
  categories: ToolCategoryOption[];
  onCreated?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [serverError, setServerError] = useState("");

  const defaultCategoryId = categories[0] ? String(categories[0].id) : "";

  const form = useForm<AddToolFormValues>({
    resolver: zodResolver(addToolSchema),
    mode: "onBlur",
    defaultValues: {
      name: "",
      sku: "",
      categoryId: defaultCategoryId,
      totalQty: "1",
      availableQty: "1",
      location: "",
      notes: "",
    },
  });

  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: AddToolFormValues) {
    setServerError("");
    const result = await createTool({
      name: values.name,
      sku: values.sku,
      categoryId: Number(values.categoryId),
      totalQty: Number(values.totalQty),
      availableQty: Number(values.availableQty),
      location: values.location ?? "",
      notes: values.notes ?? "",
    });

    if (!result.ok) {
      setServerError(result.error);
      toast.error(result.error);
      return;
    }

    toast.success("Tool added to inventory.");
    form.reset({
      name: "",
      sku: "",
      categoryId: defaultCategoryId,
      totalQty: "1",
      availableQty: "1",
      location: "",
      notes: "",
    });
    setOpen(false);
    onCreated?.();
  }

  return (
    <Drawer
      direction="right"
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        setServerError("");
        if (!nextOpen) form.reset();
      }}
    >
      <DrawerTrigger asChild>
        <Button size="sm">
          <PackagePlus data-icon="inline-start" />
          Add tool
        </Button>
      </DrawerTrigger>
      <DrawerContent className="data-[vaul-drawer-direction=right]:w-full data-[vaul-drawer-direction=right]:sm:max-w-lg">
        <DrawerHeader className="shrink-0 border-b">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <DrawerTitle>Add tool</DrawerTitle>
              <DrawerDescription>Add a tool or outstation kit item directly to `tool_audit_db`.</DrawerDescription>
            </div>
            <DrawerClose asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Close add tool">
                <X />
              </Button>
            </DrawerClose>
          </div>
        </DrawerHeader>
        <form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={form.handleSubmit(onSubmit)}>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <FieldGroup>
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="add-tool-name">Tool name</FieldLabel>
                <Input
                  id="add-tool-name"
                  placeholder="e.g. Fluke 117 Multimeter"
                  autoComplete="off"
                  aria-invalid={!!errors.name}
                  {...form.register("name")}
                />
                {errors.name && <FieldError>{errors.name.message}</FieldError>}
              </Field>

              <Field data-invalid={!!errors.sku}>
                <FieldLabel htmlFor="add-tool-sku">Tool code / SKU</FieldLabel>
                <Input
                  id="add-tool-sku"
                  placeholder="e.g. TLS-MM-001"
                  autoComplete="off"
                  aria-invalid={!!errors.sku}
                  {...form.register("sku")}
                />
                {errors.sku && <FieldError>{errors.sku.message}</FieldError>}
              </Field>

              <Controller
                name="categoryId"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="add-tool-category">Category</FieldLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="add-tool-category" className="w-full" aria-invalid={fieldState.invalid}>
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {categories.map((cat) => (
                            <SelectItem key={cat.id} value={String(cat.id)}>
                              {cat.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    {fieldState.error && <FieldError>{fieldState.error.message}</FieldError>}
                  </Field>
                )}
              />

              <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field data-invalid={!!errors.totalQty}>
                  <FieldLabel htmlFor="add-tool-total-qty">Total quantity</FieldLabel>
                  <Input
                    id="add-tool-total-qty"
                    type="number"
                    min="0"
                    max="1000000"
                    step="1"
                    aria-invalid={!!errors.totalQty}
                    {...form.register("totalQty")}
                  />
                  {errors.totalQty && <FieldError>{errors.totalQty.message}</FieldError>}
                </Field>

                <Field data-invalid={!!errors.availableQty}>
                  <FieldLabel htmlFor="add-tool-available-qty">Available quantity</FieldLabel>
                  <Input
                    id="add-tool-available-qty"
                    type="number"
                    min="0"
                    max="1000000"
                    step="1"
                    aria-invalid={!!errors.availableQty}
                    {...form.register("availableQty")}
                  />
                  {errors.availableQty && <FieldError>{errors.availableQty.message}</FieldError>}
                </Field>
              </FieldGroup>

              <Field data-invalid={!!errors.location}>
                <FieldLabel htmlFor="add-tool-location">Storage location</FieldLabel>
                <Input
                  id="add-tool-location"
                  placeholder="e.g. Rack A2 / Outstation Bay"
                  autoComplete="off"
                  {...form.register("location")}
                />
              </Field>

              <Field data-invalid={!!errors.notes}>
                <FieldLabel htmlFor="add-tool-notes">Notes</FieldLabel>
                <Textarea
                  id="add-tool-notes"
                  rows={3}
                  placeholder="Calibration notes, kit checklist, or remarks..."
                  {...form.register("notes")}
                />
              </Field>

              {serverError && <FieldError role="alert">{serverError}</FieldError>}
            </FieldGroup>
          </div>
          <DrawerFooter className="shrink-0 border-t sm:flex-row sm:justify-end">
            <DrawerClose asChild>
              <Button type="button" variant="outline" disabled={isSubmitting}>
                Cancel
              </Button>
            </DrawerClose>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : "Save tool"}
            </Button>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
