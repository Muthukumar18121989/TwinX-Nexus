"use client";
import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table/data-table";
import { Sheet } from "@/components/ui/sheet";
import { Avatar } from "@/components/ui/avatar";
import { Pill } from "@/components/patterns/status-chip";
import type { Tone } from "@/lib/status";
import { formatDate, timeAgo } from "@/lib/utils";

type Row = {
  id: string; createdAt: Date; actor: string; actorEmail: string | null; action: string; entityType: string; entityId: string;
  project: string; summary: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null;
};

const ACTION_TONE: Record<string, Tone> = {
  CREATE: "success", UPDATE: "info", DELETE: "danger", APPROVE: "success", ARCHIVE: "warning", RESTORE: "info",
  INVITE: "brand", PERMISSION_CHANGE: "warning", ROLE_CHANGE: "brand", LOGIN: "neutral",
};

const fmtTime = (d: Date) => formatDate(d, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function AuditTable({ rows }: { rows: Row[] }) {
  const [open, setOpen] = React.useState<Row | null>(null);
  const columns = React.useMemo<ColumnDef<Row, unknown>[]>(
    () => [
      { accessorKey: "createdAt", header: "When", size: 150, sortingFn: "datetime", meta: { label: "When", exportValue: (r) => new Date((r as Row).createdAt).toISOString() }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted" title={fmtTime(getValue() as Date)}>{timeAgo(getValue() as Date)}</span> },
      { accessorKey: "actor", header: "Who", size: 180, meta: { label: "Who", filter: "select" }, cell: ({ row }) => <span className="flex items-center gap-2"><Avatar name={row.original.actor} email={row.original.actorEmail} size={20} />{row.original.actor}</span> },
      { accessorKey: "action", header: "Action", size: 160, meta: { label: "Action", filter: "select" }, cell: ({ getValue }) => <Pill tone={ACTION_TONE[getValue() as string] ?? "neutral"}>{(getValue() as string).replace("_", " ").toLowerCase()}</Pill> },
      { accessorKey: "summary", header: "What", size: 380, meta: { label: "What" } },
      { accessorKey: "entityType", header: "Record type", size: 140, meta: { label: "Record type", filter: "select" }, cell: ({ getValue }) => <span className="text-fg-muted">{getValue() as string}</span> },
      { accessorKey: "project", header: "Project", size: 160, meta: { label: "Project", filter: "select" } },
    ],
    [],
  );
  return (
    <>
      <DataTable tableKey="admin-audit" data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={setOpen} initialState={{ sorting: [{ id: "createdAt", desc: true }] }} />
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={open?.summary || open?.action || ""} subtitle={open ? `${open.actor} · ${fmtTime(open.createdAt)} · ${open.project}` : ""}>
        {open && <ChangeDiff before={open.before} after={open.after} meta={{ Record: `${open.entityType} ${open.entityId}`, Action: open.action }} />}
      </Sheet>
    </>
  );
}

export function ChangeDiff({ before, after, meta }: { before: Record<string, unknown> | null; after: Record<string, unknown> | null; meta?: Record<string, string> }) {
  const keys = Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]));
  const show = (v: unknown) => (v === undefined ? "—" : typeof v === "string" ? v : JSON.stringify(v));
  return (
    <div className="space-y-5">
      {meta && (
        <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-[13px]">
          {Object.entries(meta).map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-fg-muted">{k}</dt>
              <dd className="break-all font-mono text-[12px]">{v}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      {keys.length === 0 ? (
        <p className="text-[13px] text-fg-muted">No field-level changes recorded for this event.</p>
      ) : (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[12px] text-fg-muted">
              <th className="py-1.5 font-medium">Field</th>
              <th className="py-1.5 font-medium">Before</th>
              <th className="py-1.5 font-medium">After</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k} className="border-t border-border align-top">
                <td className="py-2 pr-3 font-medium">{k}</td>
                <td className="py-2 pr-3"><span className="rounded bg-danger-soft px-1 font-mono text-[12px] text-danger line-through decoration-danger/40">{show(before?.[k])}</span></td>
                <td className="py-2"><span className="rounded bg-success-soft px-1 font-mono text-[12px] text-success">{show(after?.[k])}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
