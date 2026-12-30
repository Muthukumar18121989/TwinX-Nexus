"use client";
import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApprovalActions, type ApprovalKind } from "./approval-actions";
import { EmptyLine, ItemRow, Panel } from "./ui";
import type { ApprovalItem, Person, WorkItem } from "./queries";

type Filter = "all" | "requirement" | "design" | "technical" | "release";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "requirement", label: "Requirements" },
  { value: "design", label: "Designs" },
  { value: "technical", label: "Technical" },
  { value: "release", label: "Releases" },
];

function FilterPills({ value, onChange, counts }: { value: Filter; onChange: (f: Filter) => void; counts: Record<Filter, number> }) {
  return (
    <div role="tablist" aria-label="Filter approvals" className="mb-2 flex flex-wrap gap-1.5">
      {FILTERS.filter((f) => f.value === "all" || counts[f.value] > 0).map((f) => (
        <button
          key={f.value}
          role="tab"
          aria-selected={value === f.value}
          onClick={() => onChange(f.value)}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors",
            value === f.value ? "border-fg bg-fg text-bg" : "border-border text-fg-muted hover:border-border-strong hover:text-fg",
          )}
        >
          {f.label}
          <span className={cn("tabular-nums", value === f.value ? "text-bg/70" : "text-fg-subtle")}>{counts[f.value]}</span>
        </button>
      ))}
    </div>
  );
}

export function ApprovalsPanel({ approvals, people }: { approvals: ApprovalItem[]; people: Record<string, Person> }) {
  const group = (a: ApprovalItem) => (a.kind === "adr" || a.kind === "contract" ? "technical" : a.kind);
  const [filter, setFilter] = React.useState<Filter>("all");
  const counts = {
    all: approvals.length,
    requirement: approvals.filter((a) => a.kind === "requirement").length,
    design: approvals.filter((a) => a.kind === "design").length,
    technical: approvals.filter((a) => group(a) === "technical").length,
    release: approvals.filter((a) => a.kind === "release").length,
  };
  const shown = filter === "all" ? approvals : approvals.filter((a) => group(a) === filter);
  return (
    <Panel title="Pending approvals" count={approvals.length} subtitle="Requirements, designs, decisions and API contracts in review, and releases waiting for sign-off." testId="approvals" id="approvals">
      {approvals.length === 0 ? (
        <EmptyLine>Nothing is waiting for your approval.</EmptyLine>
      ) : (
        <>
          <FilterPills value={filter} onChange={setFilter} counts={counts} />
          <ul className="scroll-fade max-h-[440px] overflow-y-auto pr-1">
            {shown.map((a) => (
              <ItemRow
                key={a.kind + a.id}
                item={a}
                owner={a.ownerId ? people[a.ownerId] ?? null : null}
                actions={<ApprovalActions projectKey={a.projectKey} kind={a.kind as ApprovalKind} id={a.id.split(":")[0]} label={a.code} />}
              />
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

/** Items grouped by project, each group a collapsible section. */
export function GroupedItemsPanel({
  title, subtitle, items, people, empty, testId, id,
}: { title: string; subtitle: string; items: WorkItem[]; people: Record<string, Person>; empty: string; testId?: string; id?: string }) {
  const groups = React.useMemo(() => {
    const m = new Map<string, { name: string; color: string | null; items: WorkItem[] }>();
    for (const i of items) {
      const g = m.get(i.projectKey) ?? { name: i.projectName, color: i.projectColor, items: [] };
      g.items.push(i);
      m.set(i.projectKey, g);
    }
    return [...m.entries()].sort((a, b) => b[1].items.length - a[1].items.length);
  }, [items]);
  const [closed, setClosed] = React.useState<Set<string>>(new Set());
  const toggle = (k: string) => setClosed((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  return (
    <Panel title={title} count={items.length} subtitle={subtitle} testId={testId} id={id}>
      {items.length === 0 ? (
        <EmptyLine>{empty}</EmptyLine>
      ) : (
        <div className="scroll-fade max-h-[490px] space-y-2 overflow-y-auto pr-1">
          {groups.map(([key, g]) => {
            const open = !closed.has(key);
            const blocked = g.items.filter((i) => i.blocked).length;
            const overdue = g.items.filter((i) => i.overdue && !i.blocked).length;
            return (
              <div key={key} className="rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => toggle(key)}
                  aria-expanded={open}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-surface-hover"
                >
                  <span aria-hidden className="size-2 rounded-full" style={{ background: g.color ?? "var(--brand)" }} />
                  <span className="flex-1 text-[13px] font-semibold">{g.name}</span>
                  {blocked > 0 && <span className="text-[12px] font-medium text-danger">{blocked} blocked</span>}
                  {blocked > 0 && overdue > 0 && <span className="text-fg-subtle/60">·</span>}
                  {overdue > 0 && <span className="text-[12px] font-medium text-warning">{overdue} overdue</span>}
                  <ChevronDown className={cn("size-4 text-fg-subtle transition-transform", open && "rotate-180")} aria-hidden />
                </button>
                {open && (
                  <ul className="border-t border-border px-3 py-1">
                    {g.items.map((i) => <ItemRow key={i.kind + i.id} item={i} owner={i.ownerId ? people[i.ownerId] ?? null : null} showProject={false} />)}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
