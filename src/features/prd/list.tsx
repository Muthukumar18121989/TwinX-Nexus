"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { FilePen, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar } from "@/components/ui/avatar";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { EmptyState } from "@/components/patterns/empty-state";
import { StatusChip } from "@/components/patterns/status-chip";
import { saveView } from "@/features/views/actions";
import { cn, timeAgo } from "@/lib/utils";
import { createPrd, deletePrd } from "./actions";
import { TEMPLATES } from "./templates";

export const TEMPLATE_LABEL: Record<string, string> = { PRD: "PRD", BRD: "BRD", FEATURE_BRIEF: "Feature brief" };
type Row = { id: string; title: string; template: string; status: string; excerpt: string; words: number; author: string; authorUser: { name: string | null; email: string; image: string | null } | null; updatedBy: string; updatedAt: Date; createdAt: Date };

export function PrdList({ projectKey, rows, canEdit, savedViews, openNew }: { projectKey: string; rows: Row[]; canEdit: boolean; savedViews: SavedViewDef[]; openNew: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(openNew && canEdit);
  const go = (id: string) => router.push(`/p/${projectKey}/requirements/prd/${id}`);
  const columns = React.useMemo<ColumnDef<Row, unknown>[]>(() => [
    { accessorKey: "title", header: "Title", size: 420, meta: { label: "Title" }, cell: ({ row }) => <div className="min-w-0"><p className="truncate font-medium">{row.original.title}</p><p className="truncate text-[12px] text-fg-muted">{row.original.excerpt || "Empty"}</p></div> },
    { accessorKey: "template", header: "Type", size: 130, meta: { label: "Type", filter: "select", groupLabel: (v) => TEMPLATE_LABEL[String(v)] ?? String(v) }, cell: ({ getValue }) => <span className="text-fg-muted">{TEMPLATE_LABEL[getValue() as string] ?? (getValue() as string)}</span> },
    { accessorKey: "status", header: "Status", size: 150, meta: { label: "Status", filter: "select" }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { accessorKey: "words", header: "Words", size: 90, meta: { label: "Words" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{(getValue() as number).toLocaleString()}</span> },
    { accessorKey: "author", header: "Author", size: 170, meta: { label: "Author", filter: "select" }, cell: ({ row }) => <span className="flex items-center gap-2">{row.original.authorUser && <Avatar {...row.original.authorUser} size={20} />}<span className="truncate">{row.original.author}</span></span> },
    { accessorKey: "updatedAt", header: "Updated", size: 150, sortingFn: "datetime", meta: { label: "Updated" }, cell: ({ row }) => <span className="text-fg-muted">{timeAgo(row.original.updatedAt)} · {row.original.updatedBy.split(" ")[0]}</span> },
  ], []);
  return (
    <>
      <DataTable
        tableKey={`prds-${projectKey}`}
        exportName={`${projectKey}-prds`}
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        onRowClick={(r) => go(r.id)}
        savedViews={savedViews}
        onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "prds", name, shared, state }); router.refresh(); }}
        toolbar={canEdit && <Button size="sm" onClick={() => setOpen(true)}><Plus /> New document</Button>}
        bulkActions={canEdit ? [{ label: "Delete drafts", icon: <Trash2 />, variant: "danger", run: async (s) => {
          if (!window.confirm(`Delete ${s.length} document${s.length === 1 ? "" : "s"}? Only drafts are deleted. This can't be undone.`)) return;
          let n = 0; for (const d of s) { const r = await deletePrd(projectKey, d.id); if (r.ok) n++; }
          if (n) toast.success(`Deleted ${n}`); if (n < s.length) toast.warning(`Skipped ${s.length - n} that aren't drafts`); router.refresh();
        } }] : undefined}
        emptyState={<EmptyState title="No PRDs yet" description={canEdit ? "Write a PRD, BRD or feature brief here, with a template to start from. Reviews and approvals work like requirements." : "Documents written by the team will appear here."} action={canEdit && <Button onClick={() => setOpen(true)}><FilePen /> New document</Button>} />}
      />
      {canEdit && <NewPrdDialog open={open} onOpenChange={setOpen} projectKey={projectKey} onCreated={go} />}
    </>
  );
}

function NewPrdDialog({ open, onOpenChange, projectKey, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; projectKey: string; onCreated: (id: string) => void }) {
  const [title, setTitle] = React.useState("");
  const [tpl, setTpl] = React.useState("PRD");
  const [pending, start] = React.useTransition();
  React.useEffect(() => { if (open) { setTitle(""); setTpl("PRD"); } }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New document" description="Pick a template. You can change everything after." className="max-w-xl">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await createPrd(projectKey, title, tpl); if (r.ok) { onOpenChange(false); onCreated(r.data!.id); } else toast.error(r.error); }); }}>
          <div className="space-y-1.5"><Label htmlFor="prd-title">Title</Label><Input id="prd-title" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus placeholder="e.g. Alerting v2 PRD" /></div>
          <div role="radiogroup" aria-label="Template" className="grid gap-2 sm:grid-cols-2">
            {Object.entries(TEMPLATES).map(([k, t]) => (
              <button key={k} type="button" role="radio" aria-checked={tpl === k} onClick={() => setTpl(k)}
                className={cn("rounded-lg border p-3 text-left transition-colors", tpl === k ? "border-brand bg-brand-soft/40 ring-2 ring-brand/20" : "border-border hover:bg-surface-hover")}>
                <p className="text-[13px] font-medium">{t.label}</p>
                <p className="mt-0.5 text-[12px] text-fg-muted">{t.description}</p>
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={pending || title.trim().length < 3}>{pending ? "Creating…" : "Create"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
