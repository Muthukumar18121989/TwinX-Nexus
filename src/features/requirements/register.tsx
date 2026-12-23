"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { FilePlus2, Link2, MessageSquare, Send, Trash2, UserRound } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { StatusChip, Pill } from "@/components/patterns/status-chip";
import { EmptyState } from "@/components/patterns/empty-state";
import { STATUS } from "@/lib/status";
import { timeAgo } from "@/lib/utils";
import type { Person } from "@/server/members";
import { saveView } from "@/features/views/actions";
import { bulkRequirements, updateRequirement } from "./actions";
import { PRIORITY_LABEL, PRIORITY_TONE, TYPE_LABEL } from "./labels";
import { NewRequirementDialog } from "./new-dialog";
import { RequirementDrawer } from "./drawer";

export type ReqRow = {
  id: string; code: string; title: string; description: string; type: string; priority: string; status: string; version: number;
  ownerId: string | null; ownerName: string; owner: Person | null; sourceDocumentId: string | null; sourceDocument: string | null;
  acceptanceCount: number; backlogLinks: number; screenLinks: number; comments: number; createdAt: Date; updatedAt: Date;
};

type Props = {
  projectKey: string; rows: ReqRow[]; people: Person[]; documents: { id: string; title: string }[];
  canEdit: boolean; canApprove: boolean; me: { id: string; name: string | null; email: string; image: string | null };
  savedViews: SavedViewDef[]; openId: string | null; openNew: boolean; newFromDoc: string | null;
};

export function RequirementsRegister(props: Props) {
  const { projectKey, rows, people, documents, canEdit, canApprove, me } = props;
  const router = useRouter();
  const [openId, setOpenId] = React.useState<string | null>(props.openId);
  const [createOpen, setCreateOpen] = React.useState(props.openNew || !!props.newFromDoc);

  const setOpen = (id: string | null) => {
    setOpenId(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("open", id);
    else url.searchParams.delete("open");
    url.searchParams.delete("new");
    url.searchParams.delete("doc");
    window.history.replaceState(null, "", url);
  };

  const columns = React.useMemo<ColumnDef<ReqRow, unknown>[]>(
    () => [
      { accessorKey: "code", header: "ID", size: 120, meta: { label: "ID" }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{getValue() as string}</span> },
      {
        accessorKey: "title", header: "Title", size: 320, meta: { label: "Title" },
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="truncate font-medium">{row.original.title}</div>
            {row.original.description && <div className="truncate text-[12px] font-normal text-fg-subtle">{row.original.description}</div>}
          </div>
        ),
      },
      {
        accessorKey: "status", header: "Status", size: 170,
        meta: { label: "Status", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v) },
        cell: ({ row }) => (
          <span className="flex items-center gap-1.5">
            <StatusChip status={row.original.status} />
            {row.original.version > 1 && <span className="text-[11px] text-fg-subtle">v{row.original.version}</span>}
          </span>
        ),
      },
      {
        accessorKey: "type", header: "Type", size: 150,
        meta: { label: "Type", filter: "select", groupLabel: (v) => TYPE_LABEL[String(v)] ?? String(v), exportValue: (r) => TYPE_LABEL[(r as ReqRow).type], editor: { type: "select", options: Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label })) } },
        cell: ({ getValue }) => <span className="text-fg-muted">{TYPE_LABEL[getValue() as string]}</span>,
      },
      {
        accessorKey: "priority", header: "Priority", size: 140,
        meta: { label: "Priority", filter: "select", groupLabel: (v) => PRIORITY_LABEL[String(v)] ?? String(v), exportValue: (r) => PRIORITY_LABEL[(r as ReqRow).priority], editor: { type: "select", options: Object.entries(PRIORITY_LABEL).map(([value, label]) => ({ value, label })) } },
        sortingFn: (a, b) => ["MUST", "SHOULD", "COULD", "WONT"].indexOf(a.original.priority) - ["MUST", "SHOULD", "COULD", "WONT"].indexOf(b.original.priority),
        cell: ({ getValue }) => <Pill tone={PRIORITY_TONE[getValue() as string]}>{PRIORITY_LABEL[getValue() as string]}</Pill>,
      },
      {
        id: "ownerId", accessorKey: "ownerId", header: "Owner", size: 170,
        meta: { label: "Owner", filter: "select", groupLabel: (v) => people.find((p) => p.id === v)?.name ?? "Unassigned", exportValue: (r) => (r as ReqRow).ownerName, editor: { type: "select", options: people.map((p) => ({ value: p.id, label: p.name ?? p.email })) } },
        cell: ({ row }) => row.original.owner ? <span className="flex items-center gap-2"><Avatar {...row.original.owner} size={20} /><span className="truncate">{row.original.ownerName}</span></span> : <span className="text-fg-subtle">Unassigned</span>,
      },
      { accessorKey: "sourceDocument", header: "Source", size: 180, meta: { label: "Source document", filter: "select" }, cell: ({ getValue }) => (getValue() as string) ?? <span className="text-fg-subtle">—</span> },
      { accessorKey: "acceptanceCount", header: "Criteria", size: 90, meta: { label: "Acceptance criteria" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{getValue() as number}</span> },
      {
        id: "links", accessorFn: (r) => r.backlogLinks + r.screenLinks, header: "Links", size: 110, meta: { label: "Links", exportValue: (r) => `${(r as ReqRow).backlogLinks} backlog, ${(r as ReqRow).screenLinks} screens` },
        cell: ({ row }) => (
          <span className="flex items-center gap-2 text-[12px] text-fg-muted" title={`${row.original.backlogLinks} backlog items, ${row.original.screenLinks} screens`}>
            <Link2 className="size-3.5" />{row.original.backlogLinks + row.original.screenLinks}
            {row.original.comments > 0 && <><MessageSquare className="ml-1 size-3.5" />{row.original.comments}</>}
          </span>
        ),
      },
      { accessorKey: "updatedAt", header: "Updated", size: 110, sortingFn: "datetime", meta: { label: "Updated" }, cell: ({ getValue }) => <span className="text-fg-muted">{timeAgo(getValue() as Date)}</span> },
    ],
    [people],
  );

  const runBulk = async (rows: ReqRow[], op: Parameters<typeof bulkRequirements>[2], verb: string) => {
    const r = await bulkRequirements(projectKey, rows.map((x) => x.id), op);
    if (!r.ok) return void toast.error(r.error);
    const { done, skipped } = r.data!;
    if (done) toast.success(`${verb} ${done} requirement${done === 1 ? "" : "s"}`);
    if (skipped.length) toast.warning(`Skipped ${skipped.join(", ")}: not in a state that allows it`);
    router.refresh();
  };

  return (
    <>
      <DataTable
        tableKey={`requirements-${projectKey}`}
        exportName={`${projectKey}-requirements`}
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        onRowClick={(r) => setOpen(r.id)}
        canEdit={canEdit}
        onCellEdit={async (row, col, value) => {
          const r = await updateRequirement(projectKey, row.id, { [col]: value } as never);
          if (!r.ok) throw new Error(r.error);
          router.refresh();
        }}
        savedViews={props.savedViews}
        onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "requirements", name, shared, state }); router.refresh(); }}
        toolbar={canEdit && <Button size="sm" onClick={() => setCreateOpen(true)}><FilePlus2 /> New requirement</Button>}
        bulkActions={canEdit ? [
          { label: "Submit for review", icon: <Send />, run: (s) => runBulk(s, { kind: "submit" }, "Submitted") },
          { label: "Assign to me", icon: <UserRound />, run: (s) => runBulk(s, { kind: "owner", ownerId: me.id }, "Assigned") },
          { label: "Delete drafts", icon: <Trash2 />, variant: "danger", run: (s) => { if (confirmDelete(s.length)) return runBulk(s, { kind: "delete" }, "Deleted"); } },
        ] : undefined}
        emptyState={
          <EmptyState
            title="No requirements yet"
            description={canEdit ? "Capture the first requirement, or upload a PRD in Documents and create requirements from it." : "Requirements added by the BA team will appear here."}
            action={canEdit && <Button onClick={() => setCreateOpen(true)}><FilePlus2 /> New requirement</Button>}
          />
        }
      />
      {canEdit && (
        <NewRequirementDialog
          open={createOpen}
          onOpenChange={(o) => { setCreateOpen(o); if (!o) setOpen(openId); }}
          projectKey={projectKey}
          people={people}
          documents={documents}
          defaultOwner={me.id}
          defaultDoc={props.newFromDoc}
          onCreated={(id) => { router.refresh(); setOpen(id); }}
        />
      )}
      <RequirementDrawer
        projectKey={projectKey}
        id={openId}
        row={rows.find((r) => r.id === openId) ?? null}
        onClose={() => setOpen(null)}
        people={people}
        documents={documents}
        canEdit={canEdit}
        canApprove={canApprove}
        me={me}
      />
    </>
  );
}

// Destructive bulk delete gets one explicit confirmation.
function confirmDelete(n: number) {
  return window.confirm(`Delete ${n} requirement${n === 1 ? "" : "s"}? Only drafts are deleted; anything else is skipped. This can't be undone.`);
}
