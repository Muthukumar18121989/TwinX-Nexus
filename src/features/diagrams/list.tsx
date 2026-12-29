"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { ExternalLink, LayoutGrid, Plus, Table2, Trash2, Upload, Workflow } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Segmented } from "@/components/ui/tabs";
import { EmptyState } from "@/components/patterns/empty-state";
import { Pill } from "@/components/patterns/status-chip";
import { DrawerFooter, Field } from "@/features/shared/field";
import { useAct, useOpenParam, usePatch } from "@/features/shared/hooks";
import { DrawerSection } from "@/features/shared/section";
import { saveView } from "@/features/views/actions";
import { timeAgo } from "@/lib/utils";
import { createDiagram, deleteDiagram, updateDiagram } from "./actions";
import { isDrawioUrl } from "./drawio";
import { MermaidView } from "./mermaid";

export type DiagramRow = { id: string; title: string; kind: string; description: string; source: string; by: string; updatedAt: Date };
type Kind = "MERMAID" | "IMAGE" | "DRAWIO";
const KIND_LABEL: Record<string, string> = { MERMAID: "Mermaid", IMAGE: "Image", DRAWIO: "draw.io" };
const STARTER = "flowchart LR\n  web[Web app] --> api[API gateway]\n  api --> assets[Asset service]\n  assets --> db[(PostgreSQL)]";
const imageUrl = (projectKey: string, d: DiagramRow) => `/api/p/${projectKey}/diagrams/${d.id}?v=${new Date(d.updatedAt).getTime()}`;

async function sendImage(projectKey: string, file: File, fields: Record<string, string>): Promise<{ ok: true; data: { id: string } } | { ok: false; error: string }> {
  const body = new FormData();
  body.append("file", file);
  Object.entries(fields).forEach(([k, v]) => body.append(k, v));
  const res = await fetch(`/api/p/${projectKey}/diagrams`, { method: "POST", body });
  const d = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, data: d } : { ok: false, error: d.error ?? (res.status === 413 ? "That image is too large to upload." : "Upload failed.") };
}

function Drawing({ projectKey, d, source = d.source, small }: { projectKey: string; d: DiagramRow; source?: string; small?: boolean }) {
  if (d.kind === "MERMAID") return <MermaidView source={source} title={d.title} className={small ? "flex size-full items-center justify-center [&_svg]:max-h-full [&_svg]:max-w-full" : "flex min-h-40 justify-center p-4 [&_svg]:h-auto [&_svg]:max-w-full"} />;
  // eslint-disable-next-line @next/next/no-img-element -- private image that needs the viewer's session
  if (d.kind === "IMAGE") return <img src={imageUrl(projectKey, d)} alt={d.title} loading="lazy" className={small ? "size-full object-contain" : "block h-auto w-full"} />;
  if (small || !isDrawioUrl(source)) return <span className="flex size-full flex-col items-center justify-center gap-2 p-6 text-[12px] text-fg-muted"><Workflow className="size-6" />draw.io diagram</span>;
  return <iframe src={source} title={d.title} sandbox="allow-scripts allow-same-origin allow-popups" referrerPolicy="no-referrer" loading="lazy" className="block aspect-[16/10] w-full bg-white" />;
}

export function DiagramList({ projectKey, rows, savedViews, canEdit, initialOpen }: { projectKey: string; rows: DiagramRow[]; savedViews: SavedViewDef[]; canEdit: boolean; initialOpen: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useOpenParam(initialOpen);
  const [view, setView] = React.useState<"grid" | "table">("grid");
  const [creating, setCreating] = React.useState(false);
  const row = rows.find((r) => r.id === open) ?? null;
  const columns = React.useMemo<ColumnDef<DiagramRow, unknown>[]>(() => [
    { accessorKey: "title", header: "Diagram", size: 280, meta: { label: "Diagram" } },
    { accessorKey: "kind", header: "Type", size: 110, meta: { label: "Type", filter: "select", groupLabel: (v) => KIND_LABEL[String(v)] }, cell: ({ getValue }) => <Pill>{KIND_LABEL[getValue() as string]}</Pill> },
    { accessorKey: "description", header: "Description", size: 360, meta: { label: "Description", editor: { type: "text" } }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
    { accessorKey: "by", header: "Added by", size: 150, meta: { label: "Added by", filter: "select" } },
    { accessorKey: "updatedAt", header: "Updated", size: 110, sortingFn: "datetime", meta: { label: "Updated" }, cell: ({ getValue }) => <span className="text-fg-muted">{timeAgo(getValue() as Date)}</span> },
  ], []);
  const button = canEdit && <Button size="sm" onClick={() => setCreating(true)}><Plus /> New diagram</Button>;
  const empty = <EmptyState title="No diagrams yet" description="Write one in Mermaid, upload an image, or link one from draw.io." action={button} />;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Segmented aria-label="Diagram view" value={view} onChange={setView} options={[{ value: "grid", label: "Grid", icon: <LayoutGrid /> }, { value: "table", label: "Table", icon: <Table2 /> }]} />
        {view === "grid" && rows.length > 0 && <div className="ml-auto">{button}</div>}
      </div>
      {view === "table" ? (
        <DataTable
          tableKey={`diagrams-${projectKey}`} exportName={`${projectKey}-diagrams`} data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => setOpen(r.id)} canEdit={canEdit}
          onCellEdit={async (r, col, value) => { const res = await updateDiagram(projectKey, r.id, { [col]: value }); if (!res.ok) throw new Error(res.error); router.refresh(); }}
          savedViews={savedViews} onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "diagrams", name, shared, state }); router.refresh(); }} toolbar={button} emptyState={empty}
        />
      ) : rows.length ? (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => setOpen(d.id)} className="group block w-full overflow-hidden rounded-lg border border-border bg-surface text-left shadow-sm transition-shadow hover:shadow-md">
                <span className="block h-52 overflow-hidden border-b border-border bg-bg-subtle p-3"><Drawing projectKey={projectKey} d={d} small /></span>
                <span className="block p-3"><span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm font-medium group-hover:text-brand">{d.title}</span><Pill>{KIND_LABEL[d.kind]}</Pill></span><span className="mt-1 line-clamp-2 text-[12px] text-fg-muted">{d.description || `Added by ${d.by}`}</span></span>
              </button>
            </li>
          ))}
        </ul>
      ) : empty}
      <Sheet open={!!row} onOpenChange={(o) => !o && setOpen(null)} width={920} title={row?.title ?? ""} subtitle={row && `${KIND_LABEL[row.kind]} · updated ${timeAgo(row.updatedAt)}`}>
        {row && <DrawerBody key={row.id} projectKey={projectKey} row={row} canEdit={canEdit} onClose={() => setOpen(null)} />}
      </Sheet>
      {canEdit && <Dialog open={creating} onOpenChange={setCreating}>{creating && <NewDiagram projectKey={projectKey} onDone={(id) => { setCreating(false); if (id) setOpen(id); }} />}</Dialog>}
    </div>
  );
}

function DrawerBody({ projectKey, row, canEdit, onClose }: { projectKey: string; row: DiagramRow; canEdit: boolean; onClose: () => void }) {
  const { pending, act } = useAct();
  const f = usePatch({ title: row.title, description: row.description, source: row.source });
  const file = React.useRef<HTMLInputElement>(null);
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); act(() => updateDiagram(projectKey, row.id, f.changed), "Saved", f.reset); }}>
      <div className="overflow-hidden rounded-lg border border-border bg-bg-subtle"><Drawing projectKey={projectKey} d={row} source={f.v.source} /></div>
      {row.kind === "DRAWIO" && <Button asChild size="sm" variant="secondary"><a href={row.source} target="_blank" rel="noreferrer">Open in draw.io <ExternalLink /></a></Button>}
      {!canEdit ? (
        <>
          {row.description && <p className="whitespace-pre-wrap text-sm">{row.description}</p>}
          {row.kind === "MERMAID" && <DrawerSection title="Mermaid text"><pre className="overflow-auto rounded-md border border-border bg-bg-subtle p-3 font-mono text-[12px]">{row.source}</pre></DrawerSection>}
        </>
      ) : (
        <>
          <div className="space-y-4">
            <Field label="Title" id="dg-title"><Input id="dg-title" value={f.v.title} onChange={(e) => f.set({ title: e.target.value })} /></Field>
            <Field label="Description" id="dg-desc"><Textarea id="dg-desc" rows={2} className="min-h-14" value={f.v.description} onChange={(e) => f.set({ description: e.target.value })} /></Field>
            {row.kind === "MERMAID" && <Field label="Mermaid text" id="dg-source"><Textarea id="dg-source" spellCheck={false} rows={Math.min(20, Math.max(6, f.v.source.split("\n").length + 1))} className="font-mono text-[12px] leading-5" value={f.v.source} onChange={(e) => f.set({ source: e.target.value })} /></Field>}
            {row.kind === "DRAWIO" && <Field label="draw.io link" id="dg-source"><Input id="dg-source" value={f.v.source} onChange={(e) => f.set({ source: e.target.value })} /></Field>}
          </div>
          <DrawerFooter>
            <Button type="button" size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => { if (window.confirm(`Delete ${row.title}? This can't be undone.`)) act(() => deleteDiagram(projectKey, row.id), `Deleted ${row.title}`, onClose); }}><Trash2 /> Delete</Button>
            {row.kind === "IMAGE" && <><input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" tabIndex={-1} aria-label="Choose a new image" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) act(() => sendImage(projectKey, x, { id: row.id }), "Image replaced"); }} /><Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => file.current?.click()}><Upload /> Replace image</Button></>}
            <Button size="sm" type="submit" className="ml-auto" disabled={pending || !f.dirty}>{pending ? "Saving…" : "Save changes"}</Button>
          </DrawerFooter>
        </>
      )}
    </form>
  );
}

function NewDiagram({ projectKey, onDone }: { projectKey: string; onDone: (id?: string) => void }) {
  const [kind, setKind] = React.useState<Kind>("MERMAID");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [text, setText] = React.useState(STARTER);
  const [link, setLink] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const { pending, act } = useAct();
  const submit = () => {
    if (kind === "IMAGE" && !file) return void toast.error("Choose an image.");
    act(() => (kind === "IMAGE" ? sendImage(projectKey, file!, { title, description }) : createDiagram(projectKey, kind, { title, description, source: kind === "MERMAID" ? text : link })), "Diagram added", (d) => onDone(d!.id));
  };
  return (
    <DialogContent title="New diagram" className="max-w-2xl">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Segmented aria-label="Diagram type" value={kind} onChange={setKind} options={(["MERMAID", "IMAGE", "DRAWIO"] as const).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
        <Field label="Title" id="nd-title"><Input id="nd-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="System context" /></Field>
        <Field label="Description" id="nd-desc" hint="(optional)"><Input id="nd-desc" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        {kind === "MERMAID" && <Field label="Mermaid text" id="nd-text"><Textarea id="nd-text" rows={7} spellCheck={false} className="font-mono text-[12px]" value={text} onChange={(e) => setText(e.target.value)} /></Field>}
        {kind === "IMAGE" && <Field label="Image" id="nd-file"><input id="nd-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-[13px] file:mr-3 file:rounded-md file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-fg" /></Field>}
        {kind === "DRAWIO" && <Field label="draw.io link" id="nd-link"><Input id="nd-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://viewer.diagrams.net/…" /><p className="pt-1 text-[12px] text-fg-muted">In draw.io, choose File, then Publish or Embed, and copy the link. Anyone with that link can see the diagram, so upload an image instead if it’s confidential.</p></Field>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => onDone()}>Cancel</Button><Button type="submit" disabled={pending || !title.trim()}>{pending ? "Adding…" : "Add diagram"}</Button></div>
      </form>
    </DialogContent>
  );
}
