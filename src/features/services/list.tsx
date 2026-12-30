"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/patterns/empty-state";
import { Pill, StatusChip } from "@/components/patterns/status-chip";
import { SERVICE_KIND_LABEL, SERVICE_KINDS, SERVICE_STATUSES } from "@/features/apis/labels";
import { DrawerFooter, Field, OptionalSelect, personOptions } from "@/features/shared/field";
import { useAct, useOpenParam, usePatch } from "@/features/shared/hooks";
import { RecordThread } from "@/features/shared/record-thread";
import { DrawerSection } from "@/features/shared/section";
import { saveView } from "@/features/views/actions";
import { STATUS } from "@/lib/status";
import type { Person } from "@/server/members";
import { deleteService, saveService } from "./actions";

export type ServiceRow = { id: string; name: string; kind: string; status: string; description: string; repoUrl: string; ownerId: string | null; tables: string[]; apis: { id: string; method: string; path: string; status: string }[]; updatedAt: Date };
const statusOptions = SERVICE_STATUSES.map((s) => ({ value: s, label: STATUS[`SVC_${s}`].label }));
const kindOptions = SERVICE_KINDS.map((k) => ({ value: k, label: SERVICE_KIND_LABEL[k] }));

export function ServiceList({ projectKey, rows, people, savedViews, canEdit, initialOpen }: { projectKey: string; rows: ServiceRow[]; people: Person[]; savedViews: SavedViewDef[]; canEdit: boolean; initialOpen: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useOpenParam(initialOpen);
  const row = rows.find((r) => r.id === open);
  const columns = React.useMemo<ColumnDef<ServiceRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Name", size: 210, meta: { label: "Name" } },
    { accessorKey: "kind", header: "Kind", size: 110, meta: { label: "Kind", filter: "select", editor: { type: "select", options: kindOptions }, groupLabel: (v) => SERVICE_KIND_LABEL[String(v)] ?? String(v) }, cell: ({ getValue }) => <Pill>{SERVICE_KIND_LABEL[getValue() as string] ?? (getValue() as string)}</Pill> },
    { accessorKey: "status", header: "Status", size: 155, meta: { label: "Status", filter: "select", editor: { type: "select", options: statusOptions }, groupLabel: (v) => STATUS[`SVC_${v}`]?.label ?? String(v), exportValue: (r) => STATUS[`SVC_${(r as ServiceRow).status}`]?.label ?? "" }, cell: ({ getValue }) => <StatusChip status={`SVC_${getValue()}`} /> },
    { accessorKey: "description", header: "What it does", size: 320, meta: { label: "Description", editor: { type: "text" } }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
    { accessorKey: "ownerId", header: "Owner", size: 170, meta: { label: "Owner", filter: "select", editor: { type: "select", options: personOptions(people) }, groupLabel: (v) => people.find((p) => p.id === v)?.name ?? "Unassigned", exportValue: (r) => people.find((p) => p.id === (r as ServiceRow).ownerId)?.name ?? "" }, cell: ({ getValue }) => { const u = people.find((p) => p.id === getValue()); return u ? <span className="flex items-center gap-2"><Avatar {...u} size={20} /><span className="truncate">{u.name ?? u.email}</span></span> : <span className="text-fg-subtle">Unassigned</span>; } },
    { id: "tables", accessorFn: (r) => r.tables.length, header: "Tables", size: 80, meta: { label: "Tables", exportValue: (r) => (r as ServiceRow).tables.join(", ") }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{(getValue() as number) || "—"}</span> },
    { id: "apis", accessorFn: (r) => r.apis.length, header: "APIs", size: 70, meta: { label: "APIs" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{(getValue() as number) || "—"}</span> },
  ], [people]);
  const button = canEdit && <Button size="sm" onClick={() => setOpen("new")}><Plus /> New service</Button>;
  return (
    <>
      <DataTable
        tableKey={`services-${projectKey}`} exportName={`${projectKey}-services`} data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => setOpen(r.id)} canEdit={canEdit}
        onCellEdit={async (r, col, value) => { const res = await saveService(projectKey, r.id, { [col]: value }); if (!res.ok) throw new Error(res.error); router.refresh(); }}
        savedViews={savedViews} onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "services", name, shared, state }); router.refresh(); }}
        toolbar={button} emptyState={<EmptyState title="No services yet" description="List the services, databases and queues behind the product, who owns each one, and its tables." action={button} />}
      />
      <Sheet open={(open === "new" && canEdit) || !!row} onOpenChange={(o) => !o && setOpen(null)} width={600} title={row?.name ?? "New service"} subtitle={row ? `${SERVICE_KIND_LABEL[row.kind] ?? row.kind} · ${row.apis.length} API${row.apis.length === 1 ? "" : "s"}` : "A service, database, queue, cache or storage bucket."}>
        {((open === "new" && canEdit) || row) && <Editor key={open} projectKey={projectKey} row={row ?? null} people={people} canEdit={canEdit} onOpen={setOpen} />}
      </Sheet>
    </>
  );
}

function Editor({ projectKey, row, people, canEdit, onOpen }: { projectKey: string; row: ServiceRow | null; people: Person[]; canEdit: boolean; onOpen: (id: string | null) => void }) {
  const { pending, act } = useAct();
  const f = usePatch({ name: row?.name ?? "", kind: row?.kind ?? "SERVICE", status: row?.status ?? "ACTIVE", description: row?.description ?? "", repoUrl: row?.repoUrl ?? "", ownerId: row?.ownerId ?? null, tables: row?.tables.join("\n") ?? "" });
  const save = () => {
    const { tables, ...c } = row ? f.changed : f.v;
    act(() => saveService(projectKey, row?.id ?? null, { ...(c as object), ...(tables !== undefined && { tables: tables.split(/[\n,]/).map((t) => t.trim()).filter(Boolean) }) }), row ? "Saved" : `Added ${f.v.name}`, () => (row ? f.reset() : onOpen(null)));
  };
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="space-y-4">
        <Field label="Name" id="sv-name"><Input id="sv-name" disabled={!canEdit} value={f.v.name} onChange={(e) => f.set({ name: e.target.value })} placeholder="Telemetry service" /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Kind"><Select aria-label="Kind" size="sm" disabled={!canEdit} value={f.v.kind} onValueChange={(kind) => f.set({ kind })} options={kindOptions} /></Field>
          <Field label="Status"><Select aria-label="Status" size="sm" disabled={!canEdit} value={f.v.status} onValueChange={(status) => f.set({ status })} options={statusOptions} /></Field>
          <Field label="Owner"><OptionalSelect label="Owner" none="Unassigned" disabled={!canEdit} value={f.v.ownerId} onChange={(ownerId) => f.set({ ownerId })} options={personOptions(people)} /></Field>
        </div>
        <Field label="What it does" id="sv-desc"><Textarea id="sv-desc" rows={3} disabled={!canEdit} value={f.v.description} onChange={(e) => f.set({ description: e.target.value })} /></Field>
        <Field label="Tables or schemas" id="sv-tables" hint="(one per line)"><Textarea id="sv-tables" rows={Math.min(12, Math.max(4, f.v.tables.split("\n").length))} spellCheck={false} disabled={!canEdit} className="font-mono text-[12px]" value={f.v.tables} onChange={(e) => f.set({ tables: e.target.value })} placeholder={"assets\nasset_readings"} /></Field>
        <Field label="Code repository" id="sv-repo"><div className="flex gap-2"><Input id="sv-repo" disabled={!canEdit} value={f.v.repoUrl} onChange={(e) => f.set({ repoUrl: e.target.value })} placeholder="https://github.com/…" />{row?.repoUrl && <Button asChild size="icon" variant="ghost" className="size-9"><a href={row.repoUrl} target="_blank" rel="noreferrer" aria-label="Open repository"><ExternalLink /></a></Button>}</div></Field>
      </div>
      {row && (
        <>
          <DrawerSection title="APIs" count={row.apis.length}>{row.apis.length ? <ul className="space-y-1.5">{row.apis.map((a) => <li key={a.id} className="flex items-center gap-2 text-[13px]"><Link href={`/p/${projectKey}/backend?open=${a.id}`} className="min-w-0 flex-1 truncate font-mono text-[12px] hover:text-brand hover:underline">{a.method} {a.path}</Link><StatusChip status={a.status} /></li>)}</ul> : <p className="text-[13px] text-fg-subtle">No APIs belong to it. Pick this service on an API to link them.</p>}</DrawerSection>
          <RecordThread projectKey={projectKey} entityType="SERVICE" entityId={row.id} version={new Date(row.updatedAt).getTime()} />
        </>
      )}
      {canEdit && (
        <DrawerFooter>
          {row && <Button type="button" size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => { if (window.confirm(`Delete ${row.name}? This can't be undone.`)) act(() => deleteService(projectKey, row.id), `Deleted ${row.name}`, () => onOpen(null)); }}><Trash2 /> Delete</Button>}
          <Button size="sm" type="submit" className="ml-auto" disabled={pending || (row ? !f.dirty : !f.v.name.trim())}>{pending ? "Saving…" : row ? "Save changes" : "Add service"}</Button>
        </DrawerFooter>
      )}
    </form>
  );
}
