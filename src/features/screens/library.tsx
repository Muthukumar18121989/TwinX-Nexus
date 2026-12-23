"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { ArrowUpRight, Frame, ImageOff, LayoutGrid, MessageSquare, Plus, Puzzle, Search, Send, Table2, Trash2, UserRound } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Segmented } from "@/components/ui/tabs";
import { EmptyState } from "@/components/patterns/empty-state";
import { StatusChip } from "@/components/patterns/status-chip";
import { DrawerSection } from "@/features/shared/section";
import { saveView } from "@/features/views/actions";
import { STATUS } from "@/lib/status";
import { cn, timeAgo } from "@/lib/utils";
import type { Person } from "@/server/members";
import { bulkScreens, createScreen, updateScreen } from "./actions";
import { DESIGN_STATUSES } from "./labels";

export type ScreenRow = {
  id: string; code: string; name: string; module: string; route: string; designStatus: string; buildStatus: string; designerId: string | null; designer: Person | null;
  figmaUrl: string | null; version: number; imageId: string | null; components: number; hotspots: number; comments: number; updatedAt: Date; readyForDevAt: Date | null;
  requirements: { id: string; code: string; title: string }[]; flows: { id: string; code: string; name: string }[];
};

export function Thumb({ projectKey, imageId, name, className }: { projectKey: string; imageId: string | null; name: string; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-bg-subtle", className)}>
      {/* Private, already-resized images: next/image can't fetch them with the viewer's session. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {imageId ? <img src={`/api/p/${projectKey}/screen-images/${imageId}?thumb`} alt={`Preview of ${name}`} loading="lazy" className="size-full object-cover object-top" /> : <ImageOff className="size-4 text-fg-subtle" aria-label="No preview yet" />}
    </span>
  );
}

export function ScreenLibrary(props: {
  projectKey: string; rows: ScreenRow[]; people: Person[]; savedViews: SavedViewDef[]; me: { id: string }; canEdit: boolean; initialOpen: string | null; initialView: "table" | "grid";
}) {
  const { projectKey, rows, people, canEdit, me } = props;
  const router = useRouter();
  const [view, setView] = React.useState(props.initialView);
  const [openId, setOpenId] = React.useState(props.initialOpen);
  const [creating, setCreating] = React.useState(false);
  const base = `/p/${projectKey}/ux`;

  const sync = (key: string, value: string | null) => {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
    window.history.replaceState(null, "", url);
  };
  const setOpen = (id: string | null) => { setOpenId(id); sync("open", id); };

  const columns = React.useMemo<ColumnDef<ScreenRow, unknown>[]>(() => [
    {
      accessorKey: "name", header: "Screen", size: 280, meta: { label: "Screen" },
      cell: ({ row }) => (
        <span className="flex min-w-0 items-center gap-3">
          <Thumb projectKey={projectKey} imageId={row.original.imageId} name={row.original.name} className="h-8 w-12" />
          <span className="min-w-0"><span className="block truncate font-medium">{row.original.name}</span><span className="block font-mono text-[11px] font-normal text-fg-subtle">{row.original.code}</span></span>
        </span>
      ),
    },
    { accessorKey: "code", header: "ID", size: 120, meta: { label: "ID" }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{getValue() as string}</span> },
    { accessorKey: "designStatus", header: "Design status", size: 140, meta: { label: "Design status", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v), exportValue: (r) => STATUS[(r as ScreenRow).designStatus]?.label }, sortingFn: (a, b) => DESIGN_STATUSES.indexOf(a.original.designStatus as never) - DESIGN_STATUSES.indexOf(b.original.designStatus as never), cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { accessorKey: "module", header: "Module", size: 130, meta: { label: "Module", filter: "select", editor: { type: "text" } }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
    { accessorKey: "route", header: "Route", size: 180, meta: { label: "Route / URL", editor: { type: "text" } }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{(getValue() as string) || "—"}</span> },
    {
      accessorKey: "designerId", header: "Designer", size: 170,
      meta: { label: "Designer", filter: "select", groupLabel: (v) => people.find((p) => p.id === v)?.name ?? "Unassigned", exportValue: (r) => (r as ScreenRow).designer?.name ?? "", editor: { type: "select", options: people.map((p) => ({ value: p.id, label: p.name ?? p.email })) } },
      cell: ({ getValue }) => { const d = people.find((p) => p.id === getValue()); return d ? <span className="flex items-center gap-2"><Avatar {...d} size={20} /><span className="truncate">{d.name ?? d.email}</span></span> : <span className="text-fg-subtle">Unassigned</span>; },
    },
    { accessorKey: "components", header: "Components", size: 110, meta: { label: "Components" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{getValue() as number}</span> },
    { id: "requirements", accessorFn: (r) => r.requirements.map((x) => x.code).join(", "), header: "Requirements", size: 160, meta: { label: "Linked requirements" }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{(getValue() as string) || "—"}</span> },
    { id: "flows", accessorFn: (r) => r.flows.map((x) => x.name).join(", "), header: "Flows", size: 170, meta: { label: "Linked flows" }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
    { id: "figma", accessorFn: (r) => r.figmaUrl ?? "", header: "Figma", size: 80, meta: { label: "Figma link" }, cell: ({ row }) => row.original.figmaUrl ? <a href={row.original.figmaUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} aria-label={`Open ${row.original.name} in Figma`} className="inline-flex text-fg-muted hover:text-brand"><Frame className="size-4" /></a> : <span className="text-fg-subtle">—</span> },
    { accessorKey: "version", header: "Version", size: 80, meta: { label: "Version" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">v{getValue() as number}</span> },
    { accessorKey: "updatedAt", header: "Updated", size: 100, sortingFn: "datetime", meta: { label: "Updated" }, cell: ({ getValue }) => <span className="text-fg-muted">{timeAgo(getValue() as Date)}</span> },
  ], [people, projectKey]);

  const bulk = async (sel: ScreenRow[], op: Parameters<typeof bulkScreens>[2], verb: string) => {
    const r = await bulkScreens(projectKey, sel.map((s) => s.id), op);
    if (!r.ok) return void toast.error(r.error);
    const { done, skipped } = r.data!;
    if (done) toast.success(`${verb} ${done} screen${done === 1 ? "" : "s"}`);
    if (skipped.length) toast.warning(`Skipped ${skipped.length}: ${skipped[0]}`);
    router.refresh();
  };
  const newButton = canEdit && <Button size="sm" onClick={() => setCreating(true)}><Plus /> New screen</Button>;
  const empty = <EmptyState title="No screens yet" description={canEdit ? "Add the first screen, then upload a preview and list its components so developers can build it." : "Screens added by the UX team will appear here."} action={newButton} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented aria-label="Screen view" value={view} onChange={(v) => { setView(v); sync("view", v === "grid" ? v : null); }} options={[{ value: "table", label: "Table", icon: <Table2 /> }, { value: "grid", label: "Grid", icon: <LayoutGrid /> }]} />
        <p className="text-[13px] text-fg-muted">{rows.length} screen{rows.length === 1 ? "" : "s"} · {rows.filter((r) => r.designStatus === "HANDED_OFF").length} handed off · {rows.filter((r) => r.designStatus === "IN_REVIEW").length} in review</p>
      </div>
      {view === "grid" ? (rows.length ? <Grid rows={rows} projectKey={projectKey} action={newButton} /> : empty) : (
        <DataTable
          tableKey={`screens-${projectKey}`} exportName={`${projectKey}-screens`} data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => setOpen(r.id)}
          initialState={{ columnVisibility: { code: false } }}
          canEdit={canEdit}
          onCellEdit={async (row, col, value) => { const r = await updateScreen(projectKey, row.id, { [col]: value }); if (!r.ok) throw new Error(r.error); router.refresh(); }}
          savedViews={props.savedViews}
          onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "screens", name, shared, state }); router.refresh(); }}
          toolbar={newButton}
          bulkActions={canEdit ? [
            { label: "Submit for review", icon: <Send />, run: (s) => bulk(s, { kind: "submit" }, "Submitted") },
            { label: "Assign to me", icon: <UserRound />, run: (s) => bulk(s, { kind: "designer", designerId: me.id }, "Assigned") },
            { label: "Delete", icon: <Trash2 />, variant: "danger", run: (s) => { if (window.confirm(`Delete ${s.length} screen${s.length === 1 ? "" : "s"}, with their previews and component notes? Reviewed, approved or in-build screens are skipped. This can't be undone.`)) return bulk(s, { kind: "delete" }, "Deleted"); } },
          ] : undefined}
          emptyState={empty}
        />
      )}
      {canEdit && <NewScreen open={creating} onOpenChange={setCreating} projectKey={projectKey} people={people} modules={[...new Set(rows.map((r) => r.module).filter(Boolean))]} me={me} onCreated={(code) => router.push(`${base}/screens/${code}`)} />}
      <QuickView row={rows.find((r) => r.id === openId) ?? null} projectKey={projectKey} onClose={() => setOpen(null)} />
    </div>
  );
}

function Grid({ rows, projectKey, action }: { rows: ScreenRow[]; projectKey: string; action: React.ReactNode }) {
  const [q, setQ] = React.useState("");
  const [status, setStatus] = React.useState("all");
  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => (status === "all" || r.designStatus === status) && (!needle || `${r.code} ${r.name} ${r.module} ${r.route}`.toLowerCase().includes(needle)));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label="Search screens" className="h-8 pl-8 text-[13px]" />
        </div>
        <Select aria-label="Design status" size="sm" className="w-44" value={status} onValueChange={setStatus} options={[{ value: "all", label: "Any design status" }, ...DESIGN_STATUSES.map((s) => ({ value: s, label: STATUS[s].label }))]} />
        <div className="ml-auto">{action}</div>
      </div>
      {!shown.length && <p className="py-12 text-center text-[13px] text-fg-muted">No screens match.</p>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((r) => (
          <li key={r.id}>
            <Link href={`/p/${projectKey}/ux/screens/${r.code}`} className="group block overflow-hidden rounded-lg border border-border bg-surface shadow-sm transition-shadow hover:shadow-md">
              <Thumb projectKey={projectKey} imageId={r.imageId} name={r.name} className="aspect-[16/10] w-full rounded-none border-0 border-b" />
              <div className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="truncate text-sm font-medium group-hover:text-brand">{r.name}</p><p className="truncate font-mono text-[11px] text-fg-subtle">{r.code}{r.route && ` · ${r.route}`}</p></div>
                  {r.designer && <Avatar {...r.designer} size={22} />}
                </div>
                <div className="flex items-center gap-2.5 text-[12px] text-fg-muted">
                  <StatusChip status={r.designStatus} />
                  <span className="ml-auto inline-flex items-center gap-1" title={`${r.components} components`}><Puzzle className="size-3.5" />{r.components}</span>
                  {r.comments > 0 && <span className="inline-flex items-center gap-1" title={`${r.comments} comments`}><MessageSquare className="size-3.5" />{r.comments}</span>}
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function QuickView({ row, projectKey, onClose }: { row: ScreenRow | null; projectKey: string; onClose: () => void }) {
  const base = `/p/${projectKey}`;
  return (
    <Sheet open={!!row} onOpenChange={(o) => !o && onClose()} title={row?.name ?? ""} subtitle={row && <span className="font-mono text-[12px]">{row.code} · v{row.version}</span>}>
      {row && (
        <div className="space-y-6">
          <Thumb projectKey={projectKey} imageId={row.imageId} name={row.name} className="aspect-[16/10] w-full rounded-lg" />
          <Button asChild className="w-full"><Link href={`${base}/ux/screens/${row.code}`}>Open screen <ArrowUpRight /></Link></Button>
          <DrawerSection title="Details">
            <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-[13px] [&_dt]:text-fg-muted">
              <dt>Design</dt><dd><StatusChip status={row.designStatus} /></dd>
              <dt>Build</dt><dd><StatusChip status={row.buildStatus} /></dd>
              <dt>Module</dt><dd>{row.module || "—"}</dd>
              <dt>Route</dt><dd className="break-all font-mono text-[12px]">{row.route || "—"}</dd>
              <dt>Designer</dt><dd>{row.designer?.name ?? row.designer?.email ?? "Unassigned"}</dd>
              <dt>Components</dt><dd>{row.components} listed, {row.hotspots} annotated on the preview</dd>
            </dl>
          </DrawerSection>
          <DrawerSection title="Requirements" count={row.requirements.length}>
            {row.requirements.length ? <ul className="space-y-1 text-[13px]">{row.requirements.map((r) => <li key={r.id}><Link className="hover:text-brand hover:underline" href={`${base}/requirements?open=${r.id}`}><span className="font-mono text-[11px] text-fg-subtle">{r.code}</span> {r.title}</Link></li>)}</ul> : <p className="text-[13px] text-fg-subtle">None linked.</p>}
          </DrawerSection>
          <DrawerSection title="User flows" count={row.flows.length}>
            {row.flows.length ? <ul className="space-y-1 text-[13px]">{row.flows.map((f) => <li key={f.id}><Link className="hover:text-brand hover:underline" href={`${base}/ux/flows/${f.id}`}><span className="font-mono text-[11px] text-fg-subtle">{f.code}</span> {f.name}</Link></li>)}</ul> : <p className="text-[13px] text-fg-subtle">Not used in a flow yet.</p>}
          </DrawerSection>
        </div>
      )}
    </Sheet>
  );
}

function NewScreen({ open, onOpenChange, projectKey, people, modules, me, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; projectKey: string; people: Person[]; modules: string[]; me: { id: string }; onCreated: (code: string) => void }) {
  const blank = { name: "", module: "", route: "", figmaUrl: "", designerId: me.id };
  const [f, setF] = React.useState(blank);
  const [pending, start] = React.useTransition();
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New screen" description="It starts as a wireframe. You’ll add the preview and components next.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await createScreen(projectKey, f); if (r.ok) { toast.success(`Created ${r.data!.code}`); onOpenChange(false); setF(blank); onCreated(r.data!.code); } else toast.error(r.error); }); }}>
          <div className="space-y-1.5"><Label htmlFor="sc-name">Name</Label><Input id="sc-name" autoFocus value={f.name} onChange={set("name")} placeholder="Asset detail" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="sc-module">Module</Label><Input id="sc-module" list="sc-modules" value={f.module} onChange={set("module")} placeholder="Assets" /><datalist id="sc-modules">{modules.map((m) => <option key={m} value={m} />)}</datalist></div>
            <div className="space-y-1.5"><Label htmlFor="sc-route">Route</Label><Input id="sc-route" value={f.route} onChange={set("route")} placeholder="/assets/[id]" className="font-mono text-[13px]" /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="sc-figma">Figma link <span className="font-normal text-fg-subtle">(optional)</span></Label><Input id="sc-figma" value={f.figmaUrl} onChange={set("figmaUrl")} placeholder="https://www.figma.com/design/…" /></div>
          <div className="space-y-1.5"><Label>Designer</Label><Select aria-label="Designer" value={f.designerId} onValueChange={(designerId) => setF((x) => ({ ...x, designerId }))} options={people.map((p) => ({ value: p.id, label: p.name ?? p.email }))} /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create screen"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
