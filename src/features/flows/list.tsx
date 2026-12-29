"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/patterns/empty-state";
import { StatusChip } from "@/components/patterns/status-chip";
import { saveView } from "@/features/views/actions";
import { STATUS } from "@/lib/status";
import { timeAgo } from "@/lib/utils";
import { createFlow, updateFlow } from "./actions";

type FlowRow = { id: string; code: string; name: string; persona: string; description: string; status: string; updatedAt: Date; steps: number; screens: string[]; stories: string[] };

export function FlowList({ projectKey, rows, savedViews, canEdit }: { projectKey: string; rows: FlowRow[]; savedViews: SavedViewDef[]; canEdit: boolean }) {
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  const [f, setF] = React.useState({ name: "", persona: "", description: "" });
  const [pending, start] = React.useTransition();
  const go = (id: string) => router.push(`/p/${projectKey}/ux/flows/${id}`);
  const columns = React.useMemo<ColumnDef<FlowRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Flow", size: 300, meta: { label: "Flow" }, cell: ({ row: { original: r } }) => <span className="block min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="block font-mono text-[11px] font-normal text-fg-subtle">{r.code}</span></span> },
    { accessorKey: "persona", header: "Persona", size: 170, meta: { label: "Persona", filter: "select", editor: { type: "text" } }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
    { accessorKey: "steps", header: "Steps", size: 80, meta: { label: "Steps" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{getValue() as number}</span> },
    { id: "screens", accessorFn: (r) => r.screens.join(", "), header: "Linked screens", size: 280, meta: { label: "Linked screens" }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
    { id: "stories", accessorFn: (r) => r.stories.join(", "), header: "User stories", size: 200, meta: { label: "User stories" }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{(getValue() as string) || "—"}</span> },
    { accessorKey: "status", header: "Status", size: 160, meta: { label: "Status", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v) }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { accessorKey: "updatedAt", header: "Updated", size: 100, sortingFn: "datetime", meta: { label: "Updated" }, cell: ({ getValue }) => <span className="text-fg-muted">{timeAgo(getValue() as Date)}</span> },
  ], []);
  const button = canEdit && <Button size="sm" onClick={() => setCreating(true)}><Plus /> New flow</Button>;
  return (
    <>
      <DataTable
        tableKey={`flows-${projectKey}`} exportName={`${projectKey}-user-flows`} data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => go(r.id)} canEdit={canEdit}
        onCellEdit={async (r, col, value) => { const res = await updateFlow(projectKey, r.id, { [col]: value }); if (!res.ok) throw new Error(res.error); router.refresh(); }}
        savedViews={savedViews} onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "flows", name, shared, state }); router.refresh(); }}
        toolbar={button} emptyState={<EmptyState title="No user flows yet" description={canEdit ? "Draw how someone gets something done: the screens they pass through and the decisions they make." : "Flows drawn by the UX team will appear here."} action={button} />}
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent title="New user flow" description="You’ll draw the steps on the canvas next.">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await createFlow(projectKey, f); if (r.ok) go(r.data!.id); else toast.error(r.error); }); }}>
            <div className="space-y-1.5"><Label htmlFor="fl-name">Name</Label><Input id="fl-name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Acknowledge a critical alert" /></div>
            <div className="space-y-1.5"><Label htmlFor="fl-persona">Persona</Label><Input id="fl-persona" value={f.persona} onChange={(e) => setF({ ...f, persona: e.target.value })} placeholder="Plant operator" /></div>
            <div className="space-y-1.5"><Label htmlFor="fl-desc">What they’re trying to do</Label><Textarea id="fl-desc" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button><Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create flow"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
