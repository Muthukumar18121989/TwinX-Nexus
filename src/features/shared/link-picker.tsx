"use client";
import * as React from "react";
import { Command } from "cmdk";
import { Check, Plus, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

/** Searchable multi-select used to link records together. */
export function LinkPicker({
  label, options, selected, onSave, disabled,
}: { label: string; options: { id: string; label: string }[]; selected: string[]; onSave: (ids: string[]) => Promise<void> | void; disabled?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [sel, setSel] = React.useState<string[]>(selected);
  React.useEffect(() => { if (open) setSel(selected); }, [open, selected]);
  const changed = sel.length !== selected.length || sel.some((s) => !selected.includes(s));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-[12px]" disabled={disabled} aria-label={`Link ${label}`}>
          <Plus /> Link
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <Command loop>
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 text-fg-subtle" />
            <Command.Input placeholder={`Find ${label.toLowerCase()}…`} className="h-10 flex-1 bg-transparent text-[13px] outline-none placeholder:text-fg-subtle" />
          </div>
          <Command.List className="max-h-64 overflow-y-auto p-1">
            <Command.Empty className="px-3 py-6 text-center text-[13px] text-fg-muted">Nothing to link yet.</Command.Empty>
            {options.map((o) => {
              const on = sel.includes(o.id);
              return (
                <Command.Item
                  key={o.id}
                  value={o.label}
                  onSelect={() => setSel((s) => (on ? s.filter((x) => x !== o.id) : [...s, o.id]))}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] data-[selected=true]:bg-surface-hover"
                >
                  <span className={`flex size-4 shrink-0 items-center justify-center rounded border ${on ? "border-brand bg-brand text-brand-fg" : "border-border-strong"}`}>
                    {on && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <span className="truncate">{o.label}</span>
                </Command.Item>
              );
            })}
          </Command.List>
        </Command>
        <div className="flex items-center justify-between border-t border-border px-3 py-2">
          <span className="text-[12px] text-fg-muted">{sel.length} selected</span>
          <Button type="button" size="sm" disabled={!changed} onClick={async () => { await onSave(sel); setOpen(false); }}>Save links</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
