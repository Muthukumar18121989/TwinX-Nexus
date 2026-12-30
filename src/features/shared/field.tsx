"use client";
import * as React from "react";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Person } from "@/server/members";

export function Field({ label, id, hint, children }: { label: string; id?: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}{hint && <span className="ml-1 font-normal text-fg-subtle">{hint}</span>}</Label>{children}</div>;
}

const NONE = "none";
/** Select with an explicit empty choice, because Radix can't use "" as an option. */
export function OptionalSelect({ value, onChange, options, none, label, disabled }: { value: string | null; onChange: (v: string | null) => void; options: { value: string; label: React.ReactNode }[]; none: string; label: string; disabled?: boolean }) {
  return <Select aria-label={label} size="sm" disabled={disabled} value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)} options={[{ value: NONE, label: none }, ...options]} />;
}

export const personOptions = (people: Person[]) => people.map((p) => ({ value: p.id, label: p.name ?? p.email }));

/** Sticky footer for forms inside a drawer. */
export function DrawerFooter({ children }: { children: React.ReactNode }) {
  return <div className="sticky -bottom-5 -mx-6 -mb-5 flex items-center gap-2 border-t border-border bg-surface-raised px-6 py-3">{children}</div>;
}
