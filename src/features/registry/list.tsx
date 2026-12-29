"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { DataTable, type EditorMeta, type SavedViewDef } from "@/components/data-table/data-table";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/patterns/empty-state";
import { StatusChip } from "@/components/patterns/status-chip";
import { DrawerFooter, Field, OptionalSelect, personOptions } from "@/features/shared/field";
import { useAct, useOpenParam, usePatch } from "@/features/shared/hooks";
import { saveView } from "@/features/views/actions";
import { STATUS } from "@/lib/status";
import type { Person } from "@/server/members";
import { deleteItem, saveItem } from "./actions";
import { registryBySlug, type Registry } from "./config";

/** Details are spread onto the row, so the shared table can sort, filter and edit them like any column. */
export type ItemRow = { id: string; name: string; status: string; ownerId: string | null; [detail: string]: string | null };
type Props = { projectKey: string; slug: string; rows: ItemRow[]; people: Person[]; savedViews: SavedViewDef[]; canEdit: boolean; initialOpen: string | null };

export function RegistryList({ projectKey, slug, rows, people, savedViews, canEdit, initialOpen }: Props) {
  const reg = registryBySlug(slug)!;
  const router = useRouter();
  const [open, setOpen] = useOpenParam(initialOpen);
  const row = rows.find((r) => r.id === open);
  const columns = React.useMemo<ColumnDef<ItemRow, unknown>[]>(() => {
    const editor = (f: Registry["fields"][number]): EditorMeta => (f.type === "select" ? { type: "select", options: f.options!.map((o) => ({ value: o, label: o })) } : { type: "text" });
    return [
      { accessorKey: "name", header: reg.name, size: 220, meta: { label: reg.name } },
      { accessorKey: "status", header: "Status", size: 155, meta: { label: "Status", filter: "select", editor: { type: "select", options: reg.statuses.map((s) => ({ value: s, label: STATUS[`${reg.prefix}_${s}`].label })) }, groupLabel: (v) => STATUS[`${reg.prefix}_${v}`]?.label ?? String(v), exportValue: (r) => STATUS[`${reg.prefix}_${(r as ItemRow).status}`]?.label ?? "" }, cell: ({ getValue }) => <StatusChip status={`${reg.prefix}_${getValue()}`} /> },
      ...reg.fields.map((f): ColumnDef<ItemRow, unknown> => ({
        accessorKey: f.key, header: f.label, size: f.size ?? 160, meta: { label: f.label, ...(f.type === "select" && { filter: "select" as const }), ...(f.type !== "url" && { editor: editor(f) }) },
        cell: ({ getValue }) => { const v = getValue() as string; return !v ? <span className="text-fg-subtle">—</span> : f.type === "url" ? <a href={v} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-brand hover:underline">{v.replace(/^https?:\/\//, "")}</a> : <span className="text-fg-muted" title={v}>{v}</span>; },
      })),
      { accessorKey: "ownerId", header: "Owner", size: 160, meta: { label: "Owner", filter: "select", editor: { type: "select", options: personOptions(people) }, groupLabel: (v) => people.find((p) => p.id === v)?.name ?? "Unassigned", exportValue: (r) => people.find((p) => p.id === (r as ItemRow).ownerId)?.name ?? "" }, cell: ({ getValue }) => { const u = people.find((p) => p.id === getValue()); return u ? <span className="flex items-center gap-2"><Avatar {...u} size={20} /><span className="truncate">{u.name ?? u.email}</span></span> : <span className="text-fg-subtle">Unassigned</span>; } },
    ];
  }, [reg, people]);
  const button = canEdit && <Button size="sm" onClick={() => setOpen("new")}><Plus /> New {reg.singular.toLowerCase()}</Button>;
  return (
    <>
      <DataTable
        key={slug} tableKey={`${slug}-${projectKey}`} exportName={`${projectKey}-${slug}`} data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => setOpen(r.id)} canEdit={canEdit}
        initialState={{ columnVisibility: Object.fromEntries(reg.fields.filter((f) => f.column === false).map((f) => [f.key, false])) }}
        onCellEdit={async (r, col, value) => { const res = await saveItem(projectKey, slug, r.id, col === "status" || col === "ownerId" ? { [col]: value } : { details: { [col]: String(value ?? "") } }); if (!res.ok) throw new Error(res.error); router.refresh(); }}
        savedViews={savedViews} onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: slug, name, shared, state }); router.refresh(); }}
        toolbar={button} emptyState={<EmptyState title={`No ${reg.title.toLowerCase()} yet`} description={reg.empty} action={button} />}
      />
      <Sheet open={(open === "new" && canEdit) || !!row} onOpenChange={(o) => !o && setOpen(null)} title={row?.name ?? `New ${reg.singular.toLowerCase()}`} subtitle={reg.title}>
        {((open === "new" && canEdit) || row) && <Editor key={open} reg={reg} projectKey={projectKey} row={row ?? null} people={people} canEdit={canEdit} onClose={() => setOpen(null)} />}
      </Sheet>
    </>
  );
}

function Editor({ reg, projectKey, row, people, canEdit, onClose }: { reg: Registry; projectKey: string; row: ItemRow | null; people: Person[]; canEdit: boolean; onClose: () => void }) {
  const { pending, act } = useAct();
  const f = usePatch<ItemRow>(row ?? { id: "", name: "", status: reg.statuses[0], ownerId: null, ...Object.fromEntries(reg.fields.map((x) => [x.key, ""])) });
  const save = () => {
    const { name, status, ownerId, id: _id, ...details } = (row ? f.changed : f.v) as Partial<ItemRow>;
    void _id;
    act(() => saveItem(projectKey, reg.slug, row?.id ?? null, { ...(name != null && { name }), ...(status != null && { status }), ...(ownerId !== undefined && { ownerId }), details: details as Record<string, string> }), row ? "Saved" : `Added ${f.v.name}`, () => (row ? f.reset() : onClose()));
  };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Field label={reg.name} id="rg-name"><Input id="rg-name" disabled={!canEdit} value={f.v.name} onChange={(e) => f.set({ name: e.target.value })} placeholder={reg.namePlaceholder} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Status"><Select aria-label="Status" size="sm" disabled={!canEdit} value={f.v.status} onValueChange={(status) => f.set({ status })} options={reg.statuses.map((s) => ({ value: s, label: STATUS[`${reg.prefix}_${s}`].label }))} /></Field>
        <Field label="Owner"><OptionalSelect label="Owner" none="Unassigned" disabled={!canEdit} value={f.v.ownerId} onChange={(ownerId) => f.set({ ownerId })} options={personOptions(people)} /></Field>
      </div>
      {reg.fields.map((x) => {
        const id = `rg-${x.key}`, value = f.v[x.key] ?? "";
        return (
          <Field key={x.key} label={x.label} id={x.type === "select" ? undefined : id}>
            {x.type === "select" ? <OptionalSelect label={x.label} none="Not set" disabled={!canEdit} value={value || null} onChange={(v) => f.set({ [x.key]: v ?? "" })} options={x.options!.map((o) => ({ value: o, label: o }))} />
              : x.type === "long" ? <Textarea id={id} rows={3} disabled={!canEdit} value={value} onChange={(e) => f.set({ [x.key]: e.target.value })} placeholder={x.placeholder} />
              : <div className="flex gap-2"><Input id={id} disabled={!canEdit} value={value} onChange={(e) => f.set({ [x.key]: e.target.value })} placeholder={x.placeholder} />{x.type === "url" && row?.[x.key] && <Button asChild size="icon" variant="ghost" className="size-9"><a href={row[x.key]!} target="_blank" rel="noreferrer" aria-label={`Open ${x.label.toLowerCase()}`}><ExternalLink /></a></Button>}</div>}
          </Field>
        );
      })}
      {canEdit && (
        <DrawerFooter>
          {row && <Button type="button" size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => { if (window.confirm(`Delete ${row.name}? This can't be undone.`)) act(() => deleteItem(projectKey, row.id), `Deleted ${row.name}`, onClose); }}><Trash2 /> Delete</Button>}
          <Button size="sm" type="submit" className="ml-auto" disabled={pending || (row ? !f.dirty : !f.v.name.trim())}>{pending ? "Saving…" : row ? "Save changes" : "Add"}</Button>
        </DrawerFooter>
      )}
    </form>
  );
}
