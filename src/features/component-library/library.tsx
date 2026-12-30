"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { ExternalLink, Plus, Trash2, X } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/patterns/empty-state";
import { Pill } from "@/components/patterns/status-chip";
import { DrawerSection } from "@/features/shared/section";
import { StatePicker } from "@/features/screens/component-list";
import { COMPONENT_TYPES } from "@/features/screens/labels";
import { saveView } from "@/features/views/actions";
import { timeAgo } from "@/lib/utils";
import { deleteComponent, saveComponent } from "./actions";

export type PropDef = { name: string; type: string; default: string };
export type ComponentRow = { id: string; name: string; category: string; variants: string[]; states: string[]; props: PropDef[]; usageNotes: string; figmaUrl: string; updatedAt: Date; screens: { id: string; code: string; name: string }[] };

export function ComponentLibrary({ projectKey, rows, savedViews, canEdit, initialOpen }: { projectKey: string; rows: ComponentRow[]; savedViews: SavedViewDef[]; canEdit: boolean; initialOpen: string | null }) {
  const router = useRouter();
  const [open, setOpenState] = React.useState<string | null>(initialOpen); // a component id, or "new"
  const setOpen = (id: string | null) => {
    setOpenState(id);
    window.history.replaceState(null, "", id && id !== "new" ? `?open=${id}` : window.location.pathname);
  };
  const row = rows.find((r) => r.id === open);
  const columns = React.useMemo<ColumnDef<ComponentRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Component", size: 200, meta: { label: "Component" } },
    { accessorKey: "category", header: "Type", size: 140, meta: { label: "Type", filter: "select", editor: { type: "select", options: COMPONENT_TYPES.map((t) => ({ value: t, label: t })) } }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
    { id: "variants", accessorFn: (r) => r.variants.join(", "), header: "Variants", size: 260, meta: { label: "Variants" }, cell: ({ row: { original: r } }) => r.variants.length ? <span className="flex gap-1">{r.variants.slice(0, 3).map((v) => <Pill key={v}>{v}</Pill>)}{r.variants.length > 3 && <span className="self-center text-[12px] text-fg-subtle">+{r.variants.length - 3}</span>}</span> : <span className="text-fg-subtle">—</span> },
    { id: "props", accessorFn: (r) => r.props.length, header: "Props", size: 80, meta: { label: "Props" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{getValue() as number}</span> },
    { id: "used", accessorFn: (r) => r.screens.length, header: "Used in", size: 110, meta: { label: "Used in screens" }, cell: ({ getValue }) => <span className="tabular-nums">{getValue() as number} <span className="text-fg-muted">screen{getValue() === 1 ? "" : "s"}</span></span> },
    { accessorKey: "usageNotes", header: "Usage", size: 320, meta: { label: "Usage notes" }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
    { accessorKey: "updatedAt", header: "Updated", size: 100, sortingFn: "datetime", meta: { label: "Updated" }, cell: ({ getValue }) => <span className="text-fg-muted">{timeAgo(getValue() as Date)}</span> },
  ], []);
  const button = canEdit && <Button size="sm" onClick={() => setOpen("new")}><Plus /> New component</Button>;
  return (
    <>
      <DataTable
        tableKey={`components-${projectKey}`} exportName={`${projectKey}-components`} data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => setOpen(r.id)} canEdit={canEdit}
        onCellEdit={async (r, col, value) => { const res = await saveComponent(projectKey, r.id, { [col]: value }); if (!res.ok) throw new Error(res.error); router.refresh(); }}
        savedViews={savedViews} onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "components", name, shared, state }); router.refresh(); }}
        toolbar={button} emptyState={<EmptyState title="No components yet" description="The reusable parts of the TwinX Design System: buttons, inputs, tables. Screens list the ones they use." action={button} />}
      />
      <Sheet open={open === "new" || !!row} onOpenChange={(o) => !o && setOpen(null)} width={600} title={row?.name ?? "New component"} subtitle={row ? `${row.category || "Component"} · used in ${row.screens.length} screen${row.screens.length === 1 ? "" : "s"}` : "Add it once, then use it on any screen."}>
        {(open === "new" || row) && <Editor key={open} projectKey={projectKey} row={row ?? null} canEdit={canEdit} onSaved={() => { router.refresh(); if (open === "new") setOpen(null); }} onClose={() => setOpen(null)} />}
      </Sheet>
    </>
  );
}

function Editor({ projectKey, row, canEdit, onSaved, onClose }: { projectKey: string; row: ComponentRow | null; canEdit: boolean; onSaved: () => void; onClose: () => void }) {
  const [f, setF] = React.useState({ name: row?.name ?? "", category: row?.category || COMPONENT_TYPES[0], variants: row?.variants.join(", ") ?? "", states: row?.states ?? ["default"], props: row?.props ?? [], usageNotes: row?.usageNotes ?? "", figmaUrl: row?.figmaUrl ?? "" });
  const [dirty, setDirty] = React.useState(false);
  const [pending, start] = React.useTransition();
  const router = useRouter();
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setDirty(true); };
  const setProp = (i: number, p: Partial<PropDef>) => set({ props: f.props.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const save = () => start(async () => {
    const r = await saveComponent(projectKey, row?.id ?? null, { ...f, states: f.states as never, variants: f.variants.split(",").map((v) => v.trim()).filter(Boolean) });
    if (r.ok) { toast.success(row ? "Saved" : `Added ${f.name}`); setDirty(false); onSaved(); } else toast.error(r.error);
  });
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor="cl-name">Name</Label><Input id="cl-name" disabled={!canEdit} value={f.name} onChange={(e) => set({ name: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Type</Label><Select aria-label="Type" disabled={!canEdit} value={f.category} onValueChange={(category) => set({ category })} options={[...new Set([...COMPONENT_TYPES, f.category])].map((t) => ({ value: t, label: t }))} /></div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="cl-variants">Variants <span className="font-normal text-fg-subtle">(separate with commas)</span></Label><Input id="cl-variants" disabled={!canEdit} value={f.variants} onChange={(e) => set({ variants: e.target.value })} placeholder="Primary, Secondary, Ghost" /></div>
        <StatePicker value={f.states} disabled={!canEdit} onChange={(states) => set({ states })} />
        <div className="space-y-1.5"><Label htmlFor="cl-usage">Usage notes</Label><Textarea id="cl-usage" rows={4} disabled={!canEdit} value={f.usageNotes} onChange={(e) => set({ usageNotes: e.target.value })} placeholder="When to use it, when not to…" /></div>
        <div className="space-y-1.5"><Label htmlFor="cl-figma">Figma link</Label><div className="flex gap-2"><Input id="cl-figma" disabled={!canEdit} value={f.figmaUrl} onChange={(e) => set({ figmaUrl: e.target.value })} placeholder="https://www.figma.com/design/…" />{row?.figmaUrl && <Button asChild type="button" size="icon" variant="ghost" className="size-9"><a href={row.figmaUrl} target="_blank" rel="noreferrer" aria-label="Open in Figma"><ExternalLink /></a></Button>}</div></div>
      </div>
      <DrawerSection title="Props" count={f.props.length} actions={canEdit && <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => set({ props: [...f.props, { name: "", type: "string", default: "" }] })}><Plus /> Prop</Button>}>
        {f.props.length ? (
          <div className="space-y-1.5">
            <div aria-hidden className="grid grid-cols-[1fr_1fr_1fr_32px] gap-1.5 text-[12px] text-fg-muted"><span>Name</span><span>Type</span><span>Default</span></div>
            {f.props.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_32px] gap-1.5">
                {(["name", "type", "default"] as const).map((k) => <Input key={k} disabled={!canEdit} aria-label={`Prop ${i + 1} ${k}`} className="h-8 px-2 font-mono text-[12px]" value={p[k]} onChange={(e) => setProp(i, { [k]: e.target.value })} />)}
                {canEdit && <Button type="button" size="icon" variant="ghost" aria-label={`Remove prop ${p.name || i + 1}`} onClick={() => set({ props: f.props.filter((_, j) => j !== i) })}><X /></Button>}
              </div>
            ))}
          </div>
        ) : <p className="text-[13px] text-fg-subtle">No props documented.</p>}
      </DrawerSection>
      {row && (
        <DrawerSection title="Used in" count={row.screens.length}>
          {row.screens.length ? <ul className="space-y-1 text-[13px]">{row.screens.map((s) => <li key={s.id}><Link href={`/p/${projectKey}/ux/screens/${s.code}`} className="hover:text-brand hover:underline"><span className="font-mono text-[11px] text-fg-subtle">{s.code}</span> {s.name}</Link></li>)}</ul> : <p className="text-[13px] text-fg-subtle">Not on any screen yet.</p>}
        </DrawerSection>
      )}
      {canEdit && (
        <div className="sticky -bottom-5 -mx-6 -mb-5 flex items-center gap-2 border-t border-border bg-surface-raised px-6 py-3">
          {row && <Button type="button" size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => { if (window.confirm(`Delete ${row.name} from the library? This can't be undone.`)) start(async () => { const r = await deleteComponent(projectKey, row.id); if (r.ok) { toast.success(`Deleted ${row.name}`); onClose(); router.refresh(); } else toast.error(r.error); }); }}><Trash2 /> Delete</Button>}
          <Button size="sm" type="submit" className="ml-auto" disabled={pending || !dirty}>{pending ? "Saving…" : row ? "Save changes" : "Add component"}</Button>
        </div>
      )}
    </form>
  );
}
