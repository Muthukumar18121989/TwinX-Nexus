"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronRight, GripVertical, Link2, ListTree, MoreHorizontal, Pencil, Plus, Table2, Trash2 } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Segmented } from "@/components/ui/tabs";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/patterns/empty-state";
import { StatusChip } from "@/components/patterns/status-chip";
import { saveView } from "@/features/views/actions";
import { STATUS } from "@/lib/status";
import { cn } from "@/lib/utils";
import { createIANode, deleteIANode, moveIANode, updateIANode } from "./actions";
import { applyMove, flatten, IA_STATUSES, isInside, type IAFlat, type IARow } from "./tree";

type ScreenRef = { id: string; code: string; name: string; designStatus: string };
type Drop = { id: string; zone: "before" | "inside" | "after" } | null;
type R = { ok: true } | { ok: false; error: string };

export function IAView({ projectKey, nodes, screens, savedViews, canEdit, initialView }: { projectKey: string; nodes: IARow[]; screens: ScreenRef[]; savedViews: SavedViewDef[]; canEdit: boolean; initialView: "tree" | "table" }) {
  const router = useRouter();
  const [rows, setRows] = React.useState(nodes);
  React.useEffect(() => setRows(nodes), [nodes]);
  const [view, setView] = React.useState(initialView);
  const [closed, setClosed] = React.useState<Set<string>>(new Set());
  const [drag, setDrag] = React.useState<string | null>(null);
  const [drop, setDrop] = React.useState<Drop>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState<{ parentId: string | null } | null>(null);
  const [linking, setLinking] = React.useState<string | null>(null);
  const [focusId, setFocusId] = React.useState<string | null>(null);
  const items = React.useRef(new Map<string, HTMLDivElement>());

  const flat = React.useMemo(() => flatten(rows), [rows]);
  const byId = React.useMemo(() => new Map(flat.map((n) => [n.id, n])), [flat]);
  const screenOf = React.useMemo(() => new Map(screens.map((s) => [s.id, s])), [screens]);
  const hidden = (n: IAFlat) => { for (let p = n.parentId; p; p = byId.get(p)?.parentId ?? null) if (closed.has(p)) return true; return false; };
  const visible = flat.filter((n) => !hidden(n));
  const tabStop = visible.some((n) => n.id === focusId) ? focusId : visible[0]?.id;

  /** Show the change at once, and put things back if the server refuses it. */
  const optimistic = async (next: IARow[], call: () => Promise<R>) => {
    const prev = rows;
    setRows(next);
    const r = await call();
    if (!r.ok) { setRows(prev); toast.error(r.error); }
    router.refresh();
  };
  const move = (id: string, parentId: string | null, index: number) => {
    if (parentId) setClosed((c) => { const n = new Set(c); n.delete(parentId); return n; });
    setFocusId(id);
    void optimistic(applyMove(rows, id, parentId, index), () => moveIANode(projectKey, id, parentId, index)).then(() => items.current.get(id)?.focus());
  };
  const patch = (id: string, p: Partial<Pick<IARow, "label" | "status" | "screenId">>) => optimistic(rows.map((r) => (r.id === id ? { ...r, ...p } : r)), () => updateIANode(projectKey, id, p as Parameters<typeof updateIANode>[2]));
  const add = async (parentId: string | null, label: string) => {
    const r = await createIANode(projectKey, { parentId, label });
    if (!r.ok) return void toast.error(r.error);
    if (parentId) setClosed((c) => { const n = new Set(c); n.delete(parentId); return n; });
    router.refresh();
  };
  const remove = (n: IAFlat) => {
    const inside = rows.filter((r) => r.id !== n.id && isInside(rows, r.id, n.id)).length;
    if (!window.confirm(`Remove ${n.label}${inside ? ` and the ${inside} page${inside === 1 ? "" : "s"} inside it` : ""} from the sitemap? Linked screens are kept.`)) return;
    void optimistic(rows.filter((r) => !isInside(rows, r.id, n.id)), () => deleteIANode(projectKey, n.id));
  };

  // The four keyboard moves: up, down, nest under the page above, and lift out one level.
  const moves = (n: IAFlat) => {
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    const above = n.index > 0 ? byId.get(n.siblings[n.index - 1]) : undefined;
    return {
      up: n.index > 0 ? () => move(n.id, n.parentId, n.index - 1) : undefined,
      down: n.index < n.siblings.length - 1 ? () => move(n.id, n.parentId, n.index + 1) : undefined,
      nest: above ? () => move(n.id, above.id, above.childIds.length) : undefined,
      lift: parent ? () => move(n.id, parent.parentId, parent.index + 1) : undefined,
    };
  };
  const toggle = (id: string, open: boolean) => setClosed((c) => { const n = new Set(c); if (open) n.delete(id); else n.add(id); return n; });
  const focus = (id: string | undefined | null) => { if (id) { setFocusId(id); items.current.get(id)?.focus(); } };
  const onKey = (e: React.KeyboardEvent, n: IAFlat) => {
    if (e.target !== e.currentTarget) return;
    const at = visible.findIndex((v) => v.id === n.id);
    const m = moves(n);
    const run = (fn?: () => void) => { e.preventDefault(); fn?.(); };
    if (e.altKey && canEdit) {
      if (e.key === "ArrowUp") return run(m.up);
      if (e.key === "ArrowDown") return run(m.down);
      if (e.key === "ArrowRight") return run(m.nest);
      if (e.key === "ArrowLeft") return run(m.lift);
      return;
    }
    if (e.key === "ArrowDown") run(() => focus(visible[at + 1]?.id));
    else if (e.key === "ArrowUp") run(() => focus(visible[at - 1]?.id));
    else if (e.key === "ArrowRight") run(() => (closed.has(n.id) ? toggle(n.id, true) : focus(n.childIds[0])));
    else if (e.key === "ArrowLeft") run(() => (n.childIds.length && !closed.has(n.id) ? toggle(n.id, false) : focus(n.parentId)));
    else if ((e.key === "F2" || e.key === "Enter") && canEdit) run(() => setEditing(n.id));
    else if (e.key === "Delete" && canEdit) run(() => remove(n));
  };

  const dragOver = (e: React.DragEvent, n: IAFlat) => {
    if (!drag || isInside(rows, n.id, drag)) return setDrop(null);
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    const zone = y < 0.28 ? "before" : y > 0.72 && !(n.childIds.length && !closed.has(n.id)) ? "after" : "inside";
    if (drop?.id !== n.id || drop.zone !== zone) setDrop({ id: n.id, zone });
  };
  const onDrop = (e: React.DragEvent, n: IAFlat) => {
    e.preventDefault();
    if (drag && drop) {
      if (drop.zone === "inside") move(drag, n.id, n.childIds.filter((c) => c !== drag).length);
      else move(drag, n.parentId, n.siblings.filter((s) => s !== drag).indexOf(n.id) + (drop.zone === "after" ? 1 : 0));
    }
    setDrag(null); setDrop(null);
  };

  const columns = React.useMemo<ColumnDef<IAFlat, unknown>[]>(() => [
    { accessorKey: "label", header: "Page", size: 260, meta: { label: "Page", editor: { type: "text" } }, cell: ({ row }) => <span className="font-medium">{row.original.label}</span> },
    { accessorKey: "parentLabel", header: "Parent", size: 180, meta: { label: "Parent", filter: "select" }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "Top level"}</span> },
    { accessorKey: "level", header: "Level", size: 80, meta: { label: "Level", filter: "select" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{getValue() as number}</span> },
    { accessorKey: "path", header: "Path", size: 280, meta: { label: "Path" }, cell: ({ getValue }) => <span className="text-fg-muted">{getValue() as string}</span> },
    { accessorKey: "screenId", header: "Linked screen", size: 220, meta: { label: "Linked screen", exportValue: (r) => { const s = screenOf.get((r as IAFlat).screenId ?? ""); return s ? `${s.code} · ${s.name}` : ""; }, editor: { type: "select", options: screens.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` })) } }, cell: ({ getValue }) => { const s = screenOf.get(getValue() as string); return s ? <span><span className="font-mono text-[11px] text-fg-subtle">{s.code}</span> {s.name}</span> : <span className="text-fg-subtle">—</span>; } },
    { accessorKey: "status", header: "Status", size: 140, meta: { label: "Status", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v), editor: { type: "select", options: IA_STATUSES.map((s) => ({ value: s, label: STATUS[s].label })) } }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
  ], [screenOf, screens]);

  const linkNode = linking ? byId.get(linking) : undefined;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented aria-label="Sitemap view" value={view} onChange={(v) => { setView(v); window.history.replaceState(null, "", v === "table" ? "?view=table" : window.location.pathname); }} options={[{ value: "tree", label: "Tree", icon: <ListTree /> }, { value: "table", label: "Table", icon: <Table2 /> }]} />
        <p className="text-[13px] text-fg-muted">{rows.length} page{rows.length === 1 ? "" : "s"} · {rows.filter((r) => r.screenId).length} linked to a screen</p>
        {canEdit && rows.length > 0 && <Button size="sm" className="ml-auto" onClick={() => { setView("tree"); setAdding({ parentId: null }); }}><Plus /> Add page</Button>}
      </div>

      {!rows.length && !adding ? (
        <EmptyState title="No sitemap yet" description={canEdit ? "Map out the product’s pages and how they nest, then link each one to its screen." : "The UX team hasn’t mapped the pages yet."} action={canEdit && <Button onClick={() => { setView("tree"); setAdding({ parentId: null }); }}><Plus /> Add the first page</Button>} />
      ) : view === "table" ? (
        <DataTable
          tableKey={`ia-${projectKey}`} exportName={`${projectKey}-sitemap`} data={flat} columns={columns} getRowId={(r) => r.id} canEdit={canEdit}
          onCellEdit={async (row, col, value) => { const r = await updateIANode(projectKey, row.id, { [col]: value }); if (!r.ok) throw new Error(r.error); router.refresh(); }}
          savedViews={savedViews} onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "ia", name, shared, state }); router.refresh(); }}
        />
      ) : (
        <>
          <div role="tree" aria-label="Sitemap" className="rounded-lg border border-border bg-surface py-1.5 shadow-sm">
            {visible.map((n) => {
              const s = n.screenId ? screenOf.get(n.screenId) : undefined;
              const open = !closed.has(n.id);
              const m = moves(n);
              const pad = 10 + (n.level - 1) * 26;
              return (
                <React.Fragment key={n.id}>
                  <div
                    ref={(el) => { if (el) items.current.set(n.id, el); else items.current.delete(n.id); }}
                    role="treeitem" aria-level={n.level} aria-expanded={n.childIds.length ? open : undefined} aria-setsize={n.siblings.length} aria-posinset={n.index + 1} aria-selected={focusId === n.id} aria-label={n.label}
                    tabIndex={tabStop === n.id ? 0 : -1} data-node={n.label}
                    onKeyDown={(e) => onKey(e, n)} onFocus={(e) => { if (e.target === e.currentTarget) setFocusId(n.id); }}
                    draggable={canEdit && editing !== n.id}
                    onDragStart={(e) => { setDrag(n.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", n.label); }}
                    onDragOver={(e) => dragOver(e, n)} onDrop={(e) => onDrop(e, n)} onDragEnd={() => { setDrag(null); setDrop(null); }}
                    className={cn("group relative flex h-10 items-center gap-2 pr-3 -outline-offset-2 hover:bg-surface-hover", drag === n.id && "opacity-40", drop?.id === n.id && drop.zone === "inside" && "bg-brand-soft ring-2 ring-inset ring-brand")}
                    style={{ paddingLeft: pad }}
                  >
                    {drop?.id === n.id && drop.zone !== "inside" && <span aria-hidden className={cn("pointer-events-none absolute right-2 h-0.5 rounded bg-brand", drop.zone === "before" ? "-top-px" : "-bottom-px")} style={{ left: pad }} />}
                    {canEdit && <GripVertical aria-hidden className="size-4 shrink-0 cursor-grab text-fg-subtle opacity-0 group-hover:opacity-100" />}
                    {n.childIds.length ? <button type="button" tabIndex={-1} aria-label={open ? `Collapse ${n.label}` : `Expand ${n.label}`} onClick={() => toggle(n.id, !open)} className="rounded p-0.5 text-fg-subtle hover:text-fg"><ChevronRight className={cn("size-4 transition-transform", open && "rotate-90")} /></button> : <span className="size-5" />}
                    {editing === n.id ? (
                      <NameInput initial={n.label} label={`Rename ${n.label}`} onDone={(v) => { setEditing(null); if (v && v !== n.label) void patch(n.id, { label: v }); requestAnimationFrame(() => focus(n.id)); }} />
                    ) : <span className={cn("truncate text-[13px]", n.level === 1 && "font-medium")} onDoubleClick={() => canEdit && setEditing(n.id)}>{n.label}</span>}
                    {s && <Link href={`/p/${projectKey}/ux/screens/${s.code}`} draggable={false} className="hidden min-w-0 items-center gap-1 rounded-md bg-neutral-soft px-1.5 py-0.5 text-[12px] text-fg-muted hover:text-brand sm:inline-flex"><Link2 className="size-3 shrink-0" /><span className="truncate">{s.code}{s.name !== n.label && ` · ${s.name}`}</span></Link>}
                    <span className="ml-auto flex shrink-0 items-center gap-1">
                      <StatusChip status={n.status} />
                      {canEdit && <>
                        <Button size="icon" variant="ghost" className="size-7" aria-label={`Add a page under ${n.label}`} onClick={() => { toggle(n.id, true); setAdding({ parentId: n.id }); }}><Plus /></Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="size-7" aria-label={`Options for ${n.label}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52" onCloseAutoFocus={(e) => { if (editing) e.preventDefault(); }}>
                            <DropdownMenuItem onSelect={() => setEditing(n.id)}><Pencil /> Rename</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setLinking(n.id)}><Link2 /> {s ? "Change linked screen" : "Link a screen"}</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel>Status</DropdownMenuLabel>
                            {IA_STATUSES.filter((x) => x !== n.status).map((x) => <DropdownMenuItem key={x} onSelect={() => void patch(n.id, { status: x })}><StatusChip status={x} /></DropdownMenuItem>)}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem disabled={!m.up} onSelect={m.up}><ArrowUp /> Move up</DropdownMenuItem>
                            <DropdownMenuItem disabled={!m.down} onSelect={m.down}><ArrowDown /> Move down</DropdownMenuItem>
                            <DropdownMenuItem disabled={!m.nest} onSelect={m.nest}><ArrowRight /> Nest under page above</DropdownMenuItem>
                            <DropdownMenuItem disabled={!m.lift} onSelect={m.lift}><ArrowLeft /> Move out a level</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-danger" onSelect={() => remove(n)}><Trash2 /> Remove</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </>}
                    </span>
                  </div>
                  {adding && adding.parentId === n.id && <AddRow pad={pad + 26} onAdd={(v) => add(n.id, v)} onClose={() => setAdding(null)} />}
                </React.Fragment>
              );
            })}
            {adding && adding.parentId === null && <AddRow pad={10} onAdd={(v) => add(null, v)} onClose={() => setAdding(null)} />}
          </div>
          {canEdit && <p className="text-[12px] text-fg-subtle">Drag a page to reorder it or drop it onto another to nest it. On the keyboard: Alt + arrow keys to move, Enter to rename.</p>}
        </>
      )}

      <Dialog open={!!linkNode} onOpenChange={(o) => !o && setLinking(null)}>
        <DialogContent title={`Link ${linkNode?.label ?? ""} to a screen`}>
          <Select aria-label="Linked screen" value={linkNode?.screenId ?? "none"} onValueChange={(v) => { if (linkNode) void patch(linkNode.id, { screenId: v === "none" ? null : v }); setLinking(null); }} options={[{ value: "none", label: "No screen" }, ...screens.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))]} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NameInput({ initial, label, onDone }: { initial: string; label: string; onDone: (v: string | null) => void }) {
  const [v, setV] = React.useState(initial);
  const done = React.useRef(false);
  const end = (x: string | null) => { if (!done.current) { done.current = true; onDone(x); } };
  return <Input autoFocus aria-label={label} className="h-7 max-w-72 text-[13px]" value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()} onBlur={() => end(v.trim())} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") end(v.trim()); if (e.key === "Escape") end(null); }} />;
}

/** Stays open after each page, so a whole level can be typed in one go. */
function AddRow({ pad, onAdd, onClose }: { pad: number; onAdd: (v: string) => Promise<void>; onClose: () => void }) {
  const [v, setV] = React.useState("");
  return (
    <form className="flex h-10 items-center gap-2 pr-3" style={{ paddingLeft: pad + 28 }} onSubmit={(e) => { e.preventDefault(); const x = v.trim(); if (!x) return onClose(); setV(""); void onAdd(x); }}>
      <Input autoFocus aria-label="New page name" placeholder="Page name, then Enter" className="h-7 max-w-72 text-[13px]" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }} onBlur={() => { if (!v.trim()) onClose(); }} />
      <Button size="sm" type="submit" className="h-7" disabled={!v.trim()}>Add</Button>
    </form>
  );
}
