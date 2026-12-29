"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { FileJson2, Plus, Send, Trash2, UserRound } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/patterns/empty-state";
import { Pill, StatusChip } from "@/components/patterns/status-chip";
import { BUILD_STATUSES } from "@/features/build/rules";
import { DrawerFooter, Field, OptionalSelect, personOptions } from "@/features/shared/field";
import { useAct, useOpenParam, usePatch } from "@/features/shared/hooks";
import { LinkPicker } from "@/features/shared/link-picker";
import { RecordThread } from "@/features/shared/record-thread";
import { ReviewBar } from "@/features/shared/review-bar";
import { DrawerSection } from "@/features/shared/section";
import { saveView } from "@/features/views/actions";
import { STATUS, type Tone } from "@/lib/status";
import { cn } from "@/lib/utils";
import type { Person } from "@/server/members";
import { bulkApis, changeContract, createApi, deleteApi, setApiScreens, updateApi } from "./actions";
import { ImportDialog } from "./import-dialog";
import { ENV_LABEL, ENVIRONMENTS, METHODS, TEST_RESULTS, type Method } from "./labels";

export type ApiRow = {
  id: string; code: string; method: string; path: string; description: string; ownerId: string | null; status: string; testStatus: string; environments: string[]; sprintId: string | null; serviceId: string | null;
  contractStatus: string; changesNote: string | null; request: string; response: string; updatedAt: Date; screens: { id: string; code: string; name: string; buildStatus: string }[];
};
type Props = {
  projectKey: string; rows: ApiRow[]; people: Person[]; services: { id: string; name: string }[]; sprints: { id: string; name: string }[] | null; screenOptions: { id: string; label: string }[] | null;
  savedViews: SavedViewDef[]; me: { id: string }; canEdit: boolean; canApprove: boolean; initialOpen: string | null;
};
const METHOD_TONE: Record<string, Tone> = { GET: "info", POST: "success", PUT: "warning", PATCH: "warning", DELETE: "danger" };
export const MethodPill = ({ method }: { method: string }) => <Pill tone={METHOD_TONE[method]} className="w-14 shrink-0 justify-center font-mono text-[11px]">{method}</Pill>;
const labels = (values: readonly string[]) => values.map((s) => ({ value: s, label: STATUS[s].label }));
const chipMeta = (label: string) => ({ label, filter: "select" as const, groupLabel: (v: unknown) => STATUS[String(v)]?.label ?? String(v) });

export function EnvDots({ on }: { on: string[] }) {
  return <span className="flex gap-1">{ENVIRONMENTS.map((e) => { const live = on.includes(e); return <span key={e} title={`${ENV_LABEL[e]}: ${live ? "available" : "not yet"}`} className={cn("rounded px-1 text-[11px] font-medium", live ? "bg-success-soft text-success" : "text-fg-subtle line-through opacity-60")}>{ENV_LABEL[e]}<span className="sr-only">{live ? " available" : " not available"}</span></span>; })}</span>;
}

export function ApiTracker(props: Props) {
  const { projectKey, rows, people, services, sprints, canEdit, me } = props;
  const router = useRouter();
  const [openId, setOpen] = useOpenParam(props.initialOpen);
  const [dialog, setDialog] = React.useState<"new" | "import" | null>(null);

  const columns = React.useMemo<ColumnDef<ApiRow, unknown>[]>(() => [
    { id: "endpoint", accessorFn: (r) => `${r.path} ${r.method}`, header: "Endpoint", size: 310, meta: { label: "Endpoint", exportValue: (r) => `${(r as ApiRow).method} ${(r as ApiRow).path}` }, cell: ({ row: { original: r } }) => <span className="flex items-center gap-2"><MethodPill method={r.method} /><span className="truncate font-mono text-[12px]" title={r.path}>{r.path}</span></span> },
    { accessorKey: "code", header: "ID", size: 115, meta: { label: "ID" }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{getValue() as string}</span> },
    { accessorKey: "description", header: "What it does", size: 240, meta: { label: "Description", editor: { type: "text" } }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
    { accessorKey: "status", header: "Status", size: 160, sortingFn: (a, b) => BUILD_STATUSES.indexOf(a.original.status as never) - BUILD_STATUSES.indexOf(b.original.status as never), meta: { ...chipMeta("Status"), editor: { type: "select", options: labels(BUILD_STATUSES) }, exportValue: (r) => STATUS[(r as ApiRow).status].label }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { accessorKey: "contractStatus", header: "Contract", size: 155, meta: { ...chipMeta("Contract"), exportValue: (r) => STATUS[(r as ApiRow).contractStatus].label }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { accessorKey: "testStatus", header: "Tests", size: 130, meta: { ...chipMeta("Test status"), editor: { type: "select", options: labels(TEST_RESULTS) }, exportValue: (r) => STATUS[(r as ApiRow).testStatus].label }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { id: "environments", accessorFn: (r) => r.environments.length, header: "Available in", size: 185, meta: { label: "Available in", exportValue: (r) => (r as ApiRow).environments.map((e) => ENV_LABEL[e]).join(", ") }, cell: ({ row: { original: r } }) => <EnvDots on={r.environments} /> },
    { accessorKey: "ownerId", header: "Owner", size: 160, meta: { label: "Owner", filter: "select", editor: { type: "select", options: personOptions(people) }, groupLabel: (v) => people.find((p) => p.id === v)?.name ?? "Unassigned", exportValue: (r) => people.find((p) => p.id === (r as ApiRow).ownerId)?.name ?? "" }, cell: ({ getValue }) => { const u = people.find((p) => p.id === getValue()); return u ? <span className="flex items-center gap-2"><Avatar {...u} size={20} /><span className="truncate">{u.name ?? u.email}</span></span> : <span className="text-fg-subtle">Unassigned</span>; } },
    { accessorKey: "serviceId", header: "Service", size: 150, meta: { label: "Service", filter: "select", editor: { type: "select", options: services.map((s) => ({ value: s.id, label: s.name })) }, groupLabel: (v) => services.find((s) => s.id === v)?.name ?? "No service", exportValue: (r) => services.find((s) => s.id === (r as ApiRow).serviceId)?.name ?? "" }, cell: ({ getValue }) => <span className="text-fg-muted">{services.find((s) => s.id === getValue())?.name ?? "—"}</span> },
    { id: "screens", accessorFn: (r) => r.screens.length, header: "Screens", size: 90, meta: { label: "Linked screens", exportValue: (r) => (r as ApiRow).screens.map((s) => s.name).join(", ") }, cell: ({ row: { original: r } }) => <span className="tabular-nums text-fg-muted" title={r.screens.map((s) => s.name).join(", ")}>{r.screens.length || "—"}</span> },
    ...(sprints ? [{ accessorKey: "sprintId", header: "Sprint", size: 105, meta: { label: "Sprint", filter: "select", editor: { type: "select", options: sprints.map((s) => ({ value: s.id, label: s.name })) }, groupLabel: (v) => sprints.find((s) => s.id === v)?.name ?? "No sprint", exportValue: (r) => sprints.find((s) => s.id === (r as ApiRow).sprintId)?.name ?? "" }, cell: ({ getValue }) => <span className="text-fg-muted">{sprints.find((s) => s.id === getValue())?.name ?? "—"}</span> } satisfies ColumnDef<ApiRow, unknown>] : []),
  ], [people, services, sprints]);

  const bulk = async (sel: ApiRow[], op: Parameters<typeof bulkApis>[2], verb: string) => {
    const r = await bulkApis(projectKey, sel.map((s) => s.id), op);
    if (!r.ok) return void toast.error(r.error);
    if (r.data!.done) toast.success(`${verb} ${r.data!.done} API${r.data!.done === 1 ? "" : "s"}`);
    if (r.data!.skipped.length) toast.warning(`Skipped ${r.data!.skipped.length}: ${r.data!.skipped[0]}`);
    router.refresh();
  };
  const buttons = canEdit && <><Button size="sm" variant="secondary" onClick={() => setDialog("import")}><FileJson2 /> Import OpenAPI</Button><Button size="sm" onClick={() => setDialog("new")}><Plus /> New API</Button></>;
  return (
    <>
      <DataTable
        tableKey={`apis-${projectKey}`} exportName={`${projectKey}-apis`} data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => setOpen(r.id)} canEdit={canEdit} initialState={{ columnVisibility: { code: false } }}
        onCellEdit={async (r, col, value) => { const res = await updateApi(projectKey, r.id, { [col]: value }); if (!res.ok) throw new Error(res.error); router.refresh(); }}
        savedViews={props.savedViews} onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "apis", name, shared, state }); router.refresh(); }}
        toolbar={buttons} emptyState={<EmptyState title="No APIs yet" description={canEdit ? "Import an OpenAPI or Swagger file to add every endpoint at once, or add them one by one." : "Endpoints added by the backend team will appear here."} action={buttons && <div className="flex gap-2">{buttons}</div>} />}
        bulkActions={canEdit ? [
          { label: "Assign to me", icon: <UserRound />, run: (s) => bulk(s, { kind: "update", patch: { ownerId: me.id } }, "Assigned") },
          { label: "Submit contracts", icon: <Send />, run: (s) => bulk(s, { kind: "submit" }, "Submitted") },
          { label: "Delete", icon: <Trash2 />, variant: "danger", run: (s) => { if (window.confirm(`Delete ${s.length} API${s.length === 1 ? "" : "s"}? Endpoints live in Prod are skipped. This can't be undone.`)) return bulk(s, { kind: "delete" }, "Deleted"); } },
        ] : undefined}
      />
      {canEdit && <NewApi open={dialog === "new"} onOpenChange={(o) => setDialog(o ? "new" : null)} projectKey={projectKey} services={services} onCreated={setOpen} />}
      {canEdit && <ImportDialog open={dialog === "import"} onOpenChange={(o) => setDialog(o ? "import" : null)} projectKey={projectKey} services={services} />}
      <ApiDrawer {...props} row={rows.find((r) => r.id === openId) ?? null} onClose={() => setOpen(null)} />
    </>
  );
}

function NewApi({ open, onOpenChange, projectKey, services, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; projectKey: string; services: { id: string; name: string }[]; onCreated: (id: string) => void }) {
  const blank = { method: "GET" as Method, path: "", description: "", serviceId: null as string | null };
  const [f, setF] = React.useState(blank);
  const { pending, act } = useAct();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New API" description="Add the endpoint now. Its request and response come next.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); act(() => createApi(projectKey, f), "API added", (d) => { setF(blank); onOpenChange(false); onCreated(d!.id); }); }}>
          <div className="grid grid-cols-[120px_1fr] gap-3">
            <Field label="Method"><Select aria-label="Method" value={f.method} onValueChange={(method) => setF({ ...f, method: method as Method })} options={METHODS.map((m) => ({ value: m, label: m }))} /></Field>
            <Field label="Endpoint" id="na-path"><Input id="na-path" autoFocus className="font-mono text-[13px]" value={f.path} onChange={(e) => setF({ ...f, path: e.target.value })} placeholder="/api/assets/{id}" /></Field>
          </div>
          <Field label="What it does" id="na-desc"><Input id="na-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Returns one asset with its live status" /></Field>
          <Field label="Service"><OptionalSelect label="Service" none="No service" value={f.serviceId} onChange={(serviceId) => setF({ ...f, serviceId })} options={services.map((s) => ({ value: s.id, label: s.name }))} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={pending || !f.path.trim()}>{pending ? "Adding…" : "Add API"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const HINT: Record<string, string> = {
  DRAFT: "The architect hasn’t reviewed this contract yet.", IN_REVIEW: "Waiting for the architect’s review.", APPROVED: "Contract approved. Changing it sends it back to draft.", CHANGES_REQUESTED: "The architect asked for changes.",
};

function ApiDrawer(props: Props & { row: ApiRow | null; onClose: () => void }) {
  const { row, onClose } = props;
  return (
    <Sheet open={!!row} onOpenChange={(o) => !o && onClose()} width={660} title={row ? <span className="flex items-center gap-2"><MethodPill method={row.method} /><span className="truncate font-mono text-[14px]">{row.path}</span></span> : ""} subtitle={row && <span className="font-mono text-[12px]">{row.code}</span>}>
      {row && <DrawerBody key={row.id} {...props} row={row} />}
    </Sheet>
  );
}

function DrawerBody({ row, onClose, projectKey, people, services, sprints, screenOptions, canEdit, canApprove }: Props & { row: ApiRow; onClose: () => void }) {
  const { pending, act } = useAct();
  const f = usePatch({ method: row.method, path: row.path, description: row.description, status: row.status, testStatus: row.testStatus, ownerId: row.ownerId, sprintId: row.sprintId, serviceId: row.serviceId, request: row.request, response: row.response });
  const { request, response, ...rest } = f.changed;
  const save = () => act(() => updateApi(projectKey, row.id, { ...(rest as object), ...(request !== undefined && { requestSchema: request }), ...(response !== undefined && { responseSchema: response }) }), "Saved", f.reset);
  const toggleEnv = (e: string) => act(() => updateApi(projectKey, row.id, { environments: (row.environments.includes(e) ? row.environments.filter((x) => x !== e) : [...row.environments, e]) as never }));
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="space-y-2">
        <ReviewBar status={row.contractStatus} hint={HINT[row.contractStatus]} canEdit={canEdit} canApprove={canApprove} disabled={pending || f.dirty} approveLabel="Approve contract" onAct={(a, note) => act(() => changeContract(projectKey, row.id, a, note), { submit: "Sent to the architect", withdraw: "Back to draft", approve: "Contract approved", changes: "Sent back with your comment" }[a])} />
        {row.changesNote && <p className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-[13px]">{row.changesNote}</p>}
      </div>
      <DrawerSection title="Details">
        <div className="space-y-3">
          <div className="grid grid-cols-[110px_1fr] gap-3">
            <Field label="Method"><Select aria-label="Method" size="sm" disabled={!canEdit} value={f.v.method} onValueChange={(method) => f.set({ method })} options={METHODS.map((m) => ({ value: m, label: m }))} /></Field>
            <Field label="Endpoint" id="ap-path"><Input id="ap-path" disabled={!canEdit} className="h-8 font-mono text-[12px]" value={f.v.path} onChange={(e) => f.set({ path: e.target.value })} /></Field>
          </div>
          <Field label="What it does" id="ap-desc"><Textarea id="ap-desc" rows={2} disabled={!canEdit} className="min-h-14 text-[13px]" value={f.v.description} onChange={(e) => f.set({ description: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status"><Select aria-label="Status" size="sm" disabled={!canEdit} value={f.v.status} onValueChange={(status) => f.set({ status })} options={labels(BUILD_STATUSES)} /></Field>
            <Field label="Tests"><Select aria-label="Tests" size="sm" disabled={!canEdit} value={f.v.testStatus} onValueChange={(testStatus) => f.set({ testStatus })} options={labels(TEST_RESULTS)} /></Field>
            <Field label="Owner"><OptionalSelect label="Owner" none="Unassigned" disabled={!canEdit} value={f.v.ownerId} onChange={(ownerId) => f.set({ ownerId })} options={personOptions(people)} /></Field>
            <Field label="Service"><OptionalSelect label="Service" none="No service" disabled={!canEdit} value={f.v.serviceId} onChange={(serviceId) => f.set({ serviceId })} options={services.map((s) => ({ value: s.id, label: s.name }))} /></Field>
            {sprints && <Field label="Sprint"><OptionalSelect label="Sprint" none="No sprint" disabled={!canEdit} value={f.v.sprintId} onChange={(sprintId) => f.set({ sprintId })} options={sprints.map((s) => ({ value: s.id, label: s.name }))} /></Field>}
          </div>
        </div>
      </DrawerSection>
      <DrawerSection title="Available in">
        <div className="flex flex-wrap gap-2">
          {ENVIRONMENTS.map((e) => { const on = row.environments.includes(e); return <button key={e} type="button" aria-pressed={on} disabled={!canEdit || pending} onClick={() => toggleEnv(e)} className={cn("rounded-full border px-3 py-1 text-[12px] font-medium disabled:opacity-70", on ? "border-success/40 bg-success-soft text-success" : "border-border text-fg-muted hover:border-border-strong")}>{ENV_LABEL[e]}{on && " ✓"}</button>; })}
        </div>
      </DrawerSection>
      <DrawerSection title="Contract">
        <div className="space-y-3">
          {([["request", "Request schema"], ["response", "Response schema"]] as const).map(([k, label]) => (
            <Field key={k} label={label} id={`ap-${k}`} hint="(JSON)">
              {canEdit ? <Textarea id={`ap-${k}`} spellCheck={false} rows={Math.min(16, Math.max(4, f.v[k].split("\n").length))} className="font-mono text-[12px] leading-5" value={f.v[k]} onChange={(e) => f.set({ [k]: e.target.value })} placeholder={k === "request" ? '{ "body": { "assetId": "string" } }' : '{ "id": "string" }'} />
                : <pre id={`ap-${k}`} className="max-h-96 overflow-auto rounded-md border border-border bg-bg-subtle p-3 font-mono text-[12px] leading-5">{row[k] || "Not described yet."}</pre>}
            </Field>
          ))}
        </div>
      </DrawerSection>
      {screenOptions && (
        <DrawerSection title="Used on screens" count={row.screens.length} actions={canEdit && <LinkPicker label="Screens" options={screenOptions} selected={row.screens.map((s) => s.id)} onSave={(ids) => act(() => setApiScreens(projectKey, row.id, ids), "Links updated")} />}>
          {row.screens.length ? <ul className="space-y-1.5">{row.screens.map((s) => <li key={s.id} className="flex items-center gap-2 text-[13px]"><Link href={`/p/${projectKey}/ux/screens/${s.code}`} className="min-w-0 flex-1 truncate hover:text-brand hover:underline"><span className="font-mono text-[11px] text-fg-subtle">{s.code}</span> {s.name}</Link><StatusChip status={s.buildStatus} /></li>)}</ul> : <p className="text-[13px] text-fg-subtle">None linked.</p>}
        </DrawerSection>
      )}
      <RecordThread projectKey={projectKey} entityType="API" entityId={row.id} version={new Date(row.updatedAt).getTime()} />
      {canEdit && (
        <DrawerFooter>
          <Button type="button" size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => { if (window.confirm(`Delete ${row.method} ${row.path}? This can't be undone.`)) act(() => deleteApi(projectKey, row.id), `Deleted ${row.code}`, onClose); }}><Trash2 /> Delete</Button>
          <Button size="sm" type="submit" className="ml-auto" disabled={pending || !f.dirty}>{pending ? "Saving…" : "Save changes"}</Button>
        </DrawerFooter>
      )}
    </form>
  );
}
