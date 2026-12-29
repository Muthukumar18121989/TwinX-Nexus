"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/patterns/empty-state";
import { StatusChip } from "@/components/patterns/status-chip";
import { DrawerFooter, Field } from "@/features/shared/field";
import { useAct, useOpenParam, usePatch } from "@/features/shared/hooks";
import { RecordThread } from "@/features/shared/record-thread";
import { ReviewBar } from "@/features/shared/review-bar";
import { DrawerSection } from "@/features/shared/section";
import { saveView } from "@/features/views/actions";
import { STATUS } from "@/lib/status";
import { formatDate, timeAgo } from "@/lib/utils";
import { changeAdrState, createAdr, deleteAdr, updateAdr } from "./actions";

type U = { id: string; name: string | null; email: string; image: string | null };
type Ref = { id: string; code: string; title: string };
/** `status` is what readers see (SUPERSEDED once a newer decision is approved); `state` is the workflow state. */
export type AdrRow = { id: string; code: string; title: string; context: string; decision: string; consequences: string; status: string; state: string; decidedAt: Date | null; updatedAt: Date; author: U | null; replaces: Ref | null; replacedBy: (Ref & { approved: boolean }) | null; changesNote: string | null };
const PARTS = [["context", "Context", "What’s the situation, and what forces a decision now?"], ["decision", "Decision", "What are we going to do?"], ["consequences", "Consequences", "What gets easier, what gets harder, and what do we have to do next?"]] as const;
const HINT: Record<string, string> = { DRAFT: "Draft. Submit it when it’s ready for sign-off.", IN_REVIEW: "Waiting for the architect’s sign-off.", APPROVED: "Approved. It stays on record as written.", CHANGES_REQUESTED: "Changes were requested. Update it and submit again." };
type Props = { projectKey: string; rows: AdrRow[]; savedViews: SavedViewDef[]; canEdit: boolean; canApprove: boolean; initialOpen: string | null };

export function AdrList(props: Props) {
  const { projectKey, rows, canEdit } = props;
  const router = useRouter();
  const [open, setOpen] = useOpenParam(props.initialOpen);
  const [creating, setCreating] = React.useState<{ replaces: Ref | null } | null>(null);
  const columns = React.useMemo<ColumnDef<AdrRow, unknown>[]>(() => [
    { accessorKey: "title", header: "Decision", size: 360, meta: { label: "Decision" } },
    { accessorKey: "code", header: "ID", size: 120, meta: { label: "ID" }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{getValue() as string}</span> },
    { accessorKey: "status", header: "Status", size: 160, meta: { label: "Status", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v), exportValue: (r) => STATUS[(r as AdrRow).status].label }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { id: "author", accessorFn: (r) => r.author?.name ?? r.author?.email ?? "", header: "Author", size: 170, meta: { label: "Author", filter: "select" }, cell: ({ row: { original: r } }) => r.author ? <span className="flex items-center gap-2"><Avatar {...r.author} size={20} /><span className="truncate">{r.author.name ?? r.author.email}</span></span> : <span className="text-fg-subtle">—</span> },
    { accessorKey: "decidedAt", header: "Decided", size: 120, sortingFn: "datetime", meta: { label: "Decided" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{formatDate(getValue() as Date, { day: "numeric", month: "short", year: "numeric" })}</span> },
    { accessorKey: "updatedAt", header: "Updated", size: 110, sortingFn: "datetime", meta: { label: "Updated" }, cell: ({ getValue }) => <span className="text-fg-muted">{timeAgo(getValue() as Date)}</span> },
  ], []);
  const button = canEdit && <Button size="sm" onClick={() => setCreating({ replaces: null })}><Plus /> New decision</Button>;
  const row = rows.find((r) => r.id === open) ?? null;
  return (
    <>
      <DataTable
        tableKey={`adrs-${projectKey}`} exportName={`${projectKey}-decisions`} data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => setOpen(r.id)}
        savedViews={props.savedViews} onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "adrs", name, shared, state }); router.refresh(); }}
        toolbar={button} emptyState={<EmptyState title="No decisions yet" description="Record the choices that are hard to undo: what was decided, why, and what follows from it." action={button} />}
      />
      <Sheet open={!!row} onOpenChange={(o) => !o && setOpen(null)} width={680} title={row?.title ?? ""} subtitle={row && <span className="font-mono text-[12px]">{row.code}</span>}>
        {row && <DrawerBody key={row.id} {...props} row={row} onOpen={setOpen} onReplace={() => setCreating({ replaces: row })} />}
      </Sheet>
      {canEdit && <NewAdr key={creating?.replaces?.id ?? "new"} open={!!creating} replaces={creating?.replaces ?? null} projectKey={projectKey} onClose={() => setCreating(null)} onCreated={setOpen} />}
    </>
  );
}

function NewAdr({ open, replaces, projectKey, onClose, onCreated }: { open: boolean; replaces: Ref | null; projectKey: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [title, setTitle] = React.useState("");
  const { pending, act } = useAct();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={replaces ? `Replace ${replaces.code}` : "New decision"} description={replaces ? `“${replaces.title}” stays in force until the new decision is approved.` : "Name the choice. You’ll write the context, decision and consequences next."}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); act(() => createAdr(projectKey, { title, supersedesId: replaces?.id }), "Draft created", (d) => { setTitle(""); onClose(); onCreated(d!.id); }); }}>
          <Field label="Title" id="adr-title"><Input id="adr-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Use TimescaleDB for sensor readings" /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={pending || !title.trim()}>{pending ? "Creating…" : "Create draft"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DrawerBody({ projectKey, row, canEdit, canApprove, onOpen, onReplace }: Props & { row: AdrRow; onOpen: (id: string | null) => void; onReplace: () => void }) {
  const { pending, act } = useAct();
  const editable = canEdit && (row.state === "DRAFT" || row.state === "CHANGES_REQUESTED");
  const f = usePatch({ title: row.title, context: row.context, decision: row.decision, consequences: row.consequences });
  const link = (r: Ref) => <button type="button" className="font-medium text-brand hover:underline" onClick={() => onOpen(r.id)}>{r.code} · {r.title}</button>;
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); act(() => updateAdr(projectKey, row.id, f.changed), "Saved", f.reset); }}>
      <div className="space-y-2">
        <ReviewBar
          status={row.status} hint={row.status === "SUPERSEDED" ? "No longer in force. Kept on record." : f.dirty && editable ? "Save your changes before submitting." : HINT[row.state]} canEdit={canEdit} canApprove={canApprove} disabled={pending || f.dirty} approveLabel="Approve"
          onAct={(a, note) => act(() => changeAdrState(projectKey, row.id, a, note), { submit: "Submitted for sign-off", withdraw: "Back to draft", approve: "Decision approved", changes: "Sent back with your comment" }[a])}
          extra={canEdit && row.state === "APPROVED" && !row.replacedBy && <Button type="button" size="sm" variant="secondary" onClick={onReplace}><RotateCcw /> Replace</Button>}
        />
        {row.changesNote && <p className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-[13px]">{row.changesNote}</p>}
        {row.replaces && <p className="text-[13px] text-fg-muted">Replaces {link(row.replaces)}</p>}
        {row.replacedBy && <p className="text-[13px] text-fg-muted">{row.replacedBy.approved ? "Replaced by" : "A replacement is being drafted:"} {link(row.replacedBy)}</p>}
      </div>
      {editable ? (
        <div className="space-y-4">
          <Field label="Title" id="ae-title"><Input id="ae-title" value={f.v.title} onChange={(e) => f.set({ title: e.target.value })} /></Field>
          {PARTS.map(([k, label, hint]) => <Field key={k} label={label} id={`ae-${k}`}><Textarea id={`ae-${k}`} rows={5} value={f.v[k]} onChange={(e) => f.set({ [k]: e.target.value })} placeholder={hint} /></Field>)}
        </div>
      ) : PARTS.map(([k, label]) => <DrawerSection key={k} title={label}><p className="whitespace-pre-wrap text-sm leading-6">{row[k] || "Not written yet."}</p></DrawerSection>)}
      <p className="text-[12px] text-fg-subtle">{row.author ? `Written by ${row.author.name ?? row.author.email}. ` : ""}{row.decidedAt ? `Decided ${formatDate(row.decidedAt, { day: "numeric", month: "long", year: "numeric" })}.` : ""}</p>
      <RecordThread projectKey={projectKey} entityType="ADR" entityId={row.id} version={new Date(row.updatedAt).getTime()} />
      {editable && (
        <DrawerFooter>
          <Button type="button" size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => { if (window.confirm(`Delete ${row.code}? This can't be undone.`)) act(() => deleteAdr(projectKey, row.id), `Deleted ${row.code}`, () => onOpen(null)); }}><Trash2 /> Delete</Button>
          <Button size="sm" type="submit" className="ml-auto" disabled={pending || !f.dirty}>{pending ? "Saving…" : "Save changes"}</Button>
        </DrawerFooter>
      )}
    </form>
  );
}
