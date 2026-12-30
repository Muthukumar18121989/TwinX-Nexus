"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Ban, CalendarRange, ExternalLink, GitCompare, KanbanSquare, MoveRight, RefreshCw, Table2, UserRound } from "lucide-react";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Segmented } from "@/components/ui/tabs";
import { EmptyState } from "@/components/patterns/empty-state";
import { ProgressBar } from "@/components/patterns/progress";
import { StatusChip } from "@/components/patterns/status-chip";
import { DrawerFooter, Field, OptionalSelect, personOptions } from "@/features/shared/field";
import { useAct, useOpenParam, usePatch } from "@/features/shared/hooks";
import { LinkPicker } from "@/features/shared/link-picker";
import { RecordThread } from "@/features/shared/record-thread";
import { DrawerSection } from "@/features/shared/section";
import { Thumb } from "@/features/screens/library";
import { saveView } from "@/features/views/actions";
import { STATUS } from "@/lib/status";
import { cn, formatDate } from "@/lib/utils";
import type { Person } from "@/server/members";
import { bulkBuild, refreshPrs, setChecklistItem, setScreenApis, updateBuild } from "./actions";
import { BUILD_STATUSES, CHECKLIST, checkedCount, isDesignReady, parsePrUrl, type BuildState, type Checklist } from "./rules";

export type BuildRow = {
  id: string; code: string; name: string; module: string; route: string; designStatus: string; imageId: string | null; developerId: string | null; developer: Person | null;
  buildStatus: string; buildPercent: number; checklist: Checklist; sprintId: string | null; sprint: string; branch: string | null; prUrl: string | null; prStatus: string | null; storyPoints: number | null;
  startDate: Date | null; dueDate: Date | null; blockers: string | null; stagingUrl: string | null; shots: number; updatedAt: Date;
  apis: { id: string; code: string; method: string; path: string; status: string }[];
};
type Props = {
  projectKey: string; rows: BuildRow[]; people: Person[]; sprints: { id: string; name: string; status: string }[]; apiOptions: { id: string; label: string }[] | null; savedViews: SavedViewDef[]; me: { id: string };
  canEdit: boolean; canPassDesignQa: boolean; seesUx: boolean; seesSprints: boolean; initialOpen: string | null; initialView: "table" | "board";
};

const statusOptions = BUILD_STATUSES.map((s) => ({ value: s, label: STATUS[s].label }));
const isLate = (r: BuildRow) => !!r.dueDate && r.buildStatus !== "DONE" && new Date(r.dueDate).toISOString().slice(0, 10) < new Date().toISOString().slice(0, 10);

export function PrLink({ url, status }: { url: string; status: string | null }) {
  const pr = parsePrUrl(url);
  return (
    <a href={url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1.5 hover:text-brand" aria-label={`Pull request ${pr?.number ?? ""}${status ? `, ${STATUS[`PR_${status}`]?.label.toLowerCase()}` : ""}`}>
      <span className="font-mono text-[12px]">#{pr?.number}</span>{status ? <StatusChip status={`PR_${status}`} /> : <span className="text-[12px] text-fg-subtle">Not checked</span>}
    </a>
  );
}

export function BuildTracker(props: Props) {
  const { projectKey, rows, people, sprints, canEdit, me } = props;
  const router = useRouter();
  const [view, setView] = React.useState(props.initialView);
  const [openId, setOpen] = useOpenParam(props.initialOpen);
  const [checking, setChecking] = React.useState(false);

  // Bring stale pull request states up to date in the background; problems only show on a manual refresh.
  React.useEffect(() => {
    if (rows.some((r) => r.prUrl && (!r.prStatus || r.prStatus === "OPEN" || r.prStatus === "DRAFT")))
      void refreshPrs(projectKey, true).then((r) => { if (r.ok && r.data!.checked) router.refresh(); }).catch(() => {});
    // Once per visit, not on every data refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const checkPrs = async () => {
    setChecking(true);
    const r = await refreshPrs(projectKey).catch(() => ({ ok: false as const, error: "Couldn't check pull requests." }));
    setChecking(false);
    if (!r.ok) return void toast.error(r.error);
    const { checked, errors } = r.data!;
    if (checked) toast.success(`Checked ${checked} pull request${checked === 1 ? "" : "s"}`);
    errors.slice(0, 2).forEach((e) => toast.warning(e));
    router.refresh();
  };
  const edit = async (row: BuildRow, patch: Parameters<typeof updateBuild>[2]) => {
    const r = await updateBuild(projectKey, row.id, patch);
    if (!r.ok) throw new Error(r.error);
    if (r.data?.prError) toast.warning(r.data.prError);
    router.refresh();
  };
  const bulk = async (sel: BuildRow[], patch: Parameters<typeof bulkBuild>[2]) => {
    const r = await bulkBuild(projectKey, sel.map((s) => s.id), patch);
    if (!r.ok) return void toast.error(r.error);
    if (r.data!.done) toast.success(`Updated ${r.data!.done} screen${r.data!.done === 1 ? "" : "s"}`);
    if (r.data!.skipped.length) toast.warning(`Skipped ${r.data!.skipped.length}: ${r.data!.skipped[0]}`);
    router.refresh();
  };

  const columns = React.useMemo<ColumnDef<BuildRow, unknown>[]>(() => [
    {
      accessorKey: "name", header: "Screen", size: 240, meta: { label: "Screen" },
      cell: ({ row: { original: r } }) => <span className="flex min-w-0 items-center gap-3">{props.seesUx && <Thumb projectKey={projectKey} imageId={r.imageId} name={r.name} className="h-8 w-12" />}<span className="min-w-0"><span className="block truncate font-medium">{r.name}</span><span className="block font-mono text-[11px] font-normal text-fg-subtle">{r.code}</span></span></span>,
    },
    { accessorKey: "code", header: "ID", size: 120, meta: { label: "ID" }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{getValue() as string}</span> },
    { accessorKey: "buildStatus", header: "Status", size: 160, sortingFn: (a, b) => BUILD_STATUSES.indexOf(a.original.buildStatus as BuildState) - BUILD_STATUSES.indexOf(b.original.buildStatus as BuildState), meta: { label: "Status", filter: "select", editor: { type: "select", options: statusOptions }, groupLabel: (v) => STATUS[String(v)]?.label ?? String(v), exportValue: (r) => STATUS[(r as BuildRow).buildStatus].label }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { accessorKey: "buildPercent", header: "Complete", size: 130, meta: { label: "% complete", editor: { type: "number" } }, cell: ({ getValue }) => <ProgressBar value={getValue() as number} label="Build progress" /> },
    { id: "checklist", accessorFn: (r) => checkedCount(r.checklist), header: "Checks", size: 80, meta: { label: "Checklist", exportValue: (r) => `${checkedCount((r as BuildRow).checklist)} of ${CHECKLIST.length}` }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{getValue() as number}/{CHECKLIST.length}</span> },
    {
      accessorKey: "developerId", header: "Developer", size: 165,
      meta: { label: "Developer", filter: "select", editor: { type: "select", options: personOptions(people) }, groupLabel: (v) => people.find((p) => p.id === v)?.name ?? "Unassigned", exportValue: (r) => (r as BuildRow).developer?.name ?? "" },
      cell: ({ row: { original: r }, getValue }) => { const d = people.find((p) => p.id === getValue()) ?? r.developer; return d ? <span className="flex items-center gap-2"><Avatar {...d} size={20} /><span className="truncate">{d.name ?? d.email}</span></span> : <span className="text-fg-subtle">Unassigned</span>; },
    },
    { accessorKey: "blockers", header: "Blockers", size: 220, meta: { label: "Blockers", editor: { type: "text" } }, cell: ({ getValue }) => getValue() ? <span className="flex items-center gap-1.5 text-danger" title={getValue() as string}><Ban className="size-3.5 shrink-0" /><span className="truncate">{getValue() as string}</span></span> : <span className="text-fg-subtle">—</span> },
    { accessorKey: "dueDate", header: "Due", size: 110, sortingFn: "datetime", meta: { label: "Due", editor: { type: "date" } }, cell: ({ row: { original: r }, getValue }) => <span className={cn("tabular-nums", isLate(r) ? "font-medium text-danger" : "text-fg-muted")}>{formatDate(getValue() as Date)}{isLate(r) && <span className="sr-only"> (overdue)</span>}</span> },
    ...(props.seesSprints ? [{ accessorKey: "sprintId", header: "Sprint", size: 105, meta: { label: "Sprint", filter: "select", editor: { type: "select", options: sprints.map((s) => ({ value: s.id, label: s.name })) }, groupLabel: (v) => sprints.find((s) => s.id === v)?.name ?? "No sprint", exportValue: (r) => (r as BuildRow).sprint }, cell: ({ getValue }) => <span className="text-fg-muted">{sprints.find((s) => s.id === getValue())?.name ?? "—"}</span> } satisfies ColumnDef<BuildRow, unknown>] : []),
    { id: "pr", accessorFn: (r) => r.prStatus ?? (r.prUrl ? "UNCHECKED" : ""), header: "Pull request", size: 150, meta: { label: "Pull request", filter: "select", groupLabel: (v) => STATUS[`PR_${v}`]?.label ?? (v ? "Not checked" : "No pull request"), exportValue: (r) => (r as BuildRow).prUrl ?? "" }, cell: ({ row: { original: r } }) => r.prUrl ? <PrLink url={r.prUrl} status={r.prStatus} /> : <span className="text-fg-subtle">—</span> },
    { accessorKey: "branch", header: "Branch", size: 180, meta: { label: "Branch", editor: { type: "text" } }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{(getValue() as string) || "—"}</span> },
    { accessorKey: "storyPoints", header: "Points", size: 80, meta: { label: "Story points", editor: { type: "number" } }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{(getValue() as number) ?? "—"}</span> },
    { accessorKey: "startDate", header: "Start", size: 100, sortingFn: "datetime", meta: { label: "Start", editor: { type: "date" } }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{formatDate(getValue() as Date)}</span> },
    { accessorKey: "designStatus", header: "Design", size: 135, meta: { label: "Design status", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v), exportValue: (r) => STATUS[(r as BuildRow).designStatus].label }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { accessorKey: "module", header: "Module", size: 120, meta: { label: "Module", filter: "select" }, cell: ({ getValue }) => <span className="text-fg-muted">{(getValue() as string) || "—"}</span> },
  ], [people, sprints, projectKey, props.seesUx, props.seesSprints]);

  const empty = <EmptyState title="No screens to build yet" description="Screens appear here as soon as the UX team adds them. They can be built once their design is approved." action={props.seesUx && <Button asChild size="sm" variant="secondary"><Link href={`/p/${projectKey}/ux/screens`}>Open the screen library</Link></Button>} />;
  const active = sprints.find((s) => s.status === "ACTIVE");
  const prButton = rows.some((r) => r.prUrl) && <Button size="sm" variant="secondary" disabled={checking} onClick={checkPrs}><RefreshCw className={cn(checking && "animate-spin")} /> Check PRs</Button>;
  const count = (s: string) => rows.filter((r) => r.buildStatus === s).length;
  const blocked = rows.filter((r) => r.blockers).length, late = rows.filter(isLate).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented aria-label="Tracker view" value={view} onChange={(v) => { setView(v); const u = new URL(window.location.href); if (v === "board") u.searchParams.set("view", v); else u.searchParams.delete("view"); window.history.replaceState(null, "", u); }} options={[{ value: "table", label: "Table", icon: <Table2 /> }, { value: "board", label: "Board", icon: <KanbanSquare /> }]} />
        <p className="text-[13px] text-fg-muted">{count("DONE")} of {rows.length} done · {count("IN_PROGRESS") + count("CODE_REVIEW") + count("QA")} under way{blocked > 0 && <span className="text-danger"> · {blocked} blocked</span>}{late > 0 && <span className="text-danger"> · {late} overdue</span>}</p>
        {view === "board" && <div className="ml-auto">{prButton}</div>}
      </div>
      {view === "board" ? (rows.length ? <Board rows={rows} canEdit={canEdit} onOpen={setOpen} onMove={edit} /> : empty) : (
        <DataTable
          tableKey={`build-${projectKey}`} exportName={`${projectKey}-frontend`} data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => setOpen(r.id)}
          initialState={{ columnVisibility: { code: false, module: false, startDate: false } }} canEdit={canEdit}
          onCellEdit={(row, col, value) => edit(row, { [col]: value })}
          savedViews={props.savedViews} onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "build", name, shared, state }); router.refresh(); }}
          toolbar={prButton} emptyState={empty}
          bulkActions={canEdit ? [
            { label: "Assign to me", icon: <UserRound />, run: (s) => bulk(s, { developerId: me.id }) },
            { label: "Start", icon: <MoveRight />, run: (s) => bulk(s, { buildStatus: "IN_PROGRESS" }) },
            ...(active ? [{ label: `Add to ${active.name}`, icon: <CalendarRange />, run: (s: BuildRow[]) => bulk(s, { sprintId: active.id }) }] : []),
          ] : undefined}
        />
      )}
      <BuildDrawer {...props} row={rows.find((r) => r.id === openId) ?? null} onClose={() => setOpen(null)} />
    </div>
  );
}

function Board({ rows, canEdit, onOpen, onMove }: { rows: BuildRow[]; canEdit: boolean; onOpen: (id: string) => void; onMove: (r: BuildRow, patch: { buildStatus: BuildState }) => Promise<void> }) {
  const [moved, setMoved] = React.useOptimistic<Record<string, string>, [string, string]>({}, (m, [id, s]) => ({ ...m, [id]: s }));
  const [, start] = React.useTransition();
  const [drag, setDrag] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const move = (id: string | null, to: BuildState) => {
    const r = rows.find((x) => x.id === id);
    if (!r || r.buildStatus === to) return;
    start(async () => { setMoved([r.id, to]); try { await onMove(r, { buildStatus: to }); } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't move that screen."); } });
  };
  return (
    <div className="grid auto-cols-[minmax(230px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2">
      {BUILD_STATUSES.map((s) => {
        const cards = rows.filter((r) => (moved[r.id] ?? r.buildStatus) === s);
        return (
          <section
            key={s} aria-label={STATUS[s].label} data-column={s} className={cn("min-h-40 rounded-lg border border-border bg-bg-subtle p-2 transition-colors", over === s && drag && "border-brand bg-brand-soft/50")}
            onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(s); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
            onDrop={(e) => { e.preventDefault(); move(drag, s); setDrag(null); setOver(null); }}
          >
            <h2 className="flex items-center justify-between px-1 pb-2 pt-0.5"><StatusChip status={s} /><span className="text-[12px] tabular-nums text-fg-muted">{cards.length}</span></h2>
            <ul className="space-y-2">
              {cards.map((r) => (
                <li key={r.id} data-card={r.code} draggable={canEdit} onDragStart={(e) => { setDrag(r.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.code); }} onDragEnd={() => { setDrag(null); setOver(null); }} className={cn("space-y-2 rounded-md border border-border bg-surface p-3 shadow-sm", canEdit && "cursor-grab active:cursor-grabbing", drag === r.id && "opacity-50")}>
                  <div className="flex items-start gap-2">
                    <button type="button" onClick={() => onOpen(r.id)} className="min-w-0 flex-1 text-left hover:text-brand"><span className="block truncate text-[13px] font-medium">{r.name}</span><span className="block font-mono text-[11px] text-fg-subtle">{r.code}{r.storyPoints ? ` · ${r.storyPoints} pts` : ""}</span></button>
                    {r.developer && <Avatar {...r.developer} size={22} />}
                  </div>
                  {r.blockers && <p className="flex items-start gap-1.5 text-[12px] text-danger"><Ban className="mt-0.5 size-3.5 shrink-0" /><span className="line-clamp-2">{r.blockers}</span></p>}
                  {s !== "NOT_STARTED" && s !== "DONE" && <ProgressBar value={r.buildPercent} label="Build progress" />}
                  <div className="flex min-h-6 items-center justify-between gap-2 text-[12px]">
                    {r.dueDate && s !== "DONE" ? <span className={isLate(r) ? "font-medium text-danger" : "text-fg-muted"}>{isLate(r) ? "Overdue" : "Due"} {formatDate(r.dueDate)}</span> : s === "NOT_STARTED" && !isDesignReady(r.designStatus) ? <span className="text-fg-subtle">Design not approved</span> : <span />}
                    {canEdit && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button size="sm" variant="ghost" className="h-6 px-1.5 text-[12px]" aria-label={`Move ${r.name}`}>Move</Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">{BUILD_STATUSES.filter((x) => x !== s).map((x) => <DropdownMenuItem key={x} onSelect={() => move(r.id, x)}>{STATUS[x].label}</DropdownMenuItem>)}</DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

const day = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");

function BuildDrawer({ row, onClose, projectKey, people, sprints, apiOptions, canEdit, canPassDesignQa, seesUx, seesSprints }: Props & { row: BuildRow | null; onClose: () => void }) {
  return (
    <Sheet open={!!row} onOpenChange={(o) => !o && onClose()} width={620} title={row?.name ?? ""} subtitle={row && <span className="flex items-center gap-2"><span className="font-mono text-[12px]">{row.code}{row.route && ` · ${row.route}`}</span></span>}>
      {row && <DrawerBody key={row.id} {...{ row, projectKey, people, sprints, apiOptions, canEdit, canPassDesignQa, seesUx, seesSprints }} />}
    </Sheet>
  );
}

function DrawerBody({ row, projectKey, people, sprints, apiOptions, canEdit, canPassDesignQa, seesUx, seesSprints }: Omit<Props, "rows" | "savedViews" | "me" | "initialOpen" | "initialView"> & { row: BuildRow }) {
  const { pending, act } = useAct();
  const f = usePatch({ buildStatus: row.buildStatus, buildPercent: String(row.buildPercent), developerId: row.developerId, sprintId: row.sprintId, storyPoints: String(row.storyPoints ?? ""), startDate: day(row.startDate), dueDate: day(row.dueDate), blockers: row.blockers ?? "", branch: row.branch ?? "", prUrl: row.prUrl ?? "", stagingUrl: row.stagingUrl ?? "" });
  const save = () => {
    const c = f.changed;
    act(() => updateBuild(projectKey, row.id, {
      ...c, buildStatus: c.buildStatus as BuildState | undefined, buildPercent: c.buildPercent === undefined ? undefined : c.buildPercent === "" ? NaN : Number(c.buildPercent),
      storyPoints: c.storyPoints === undefined ? undefined : c.storyPoints === "" ? null : Number(c.storyPoints), startDate: c.startDate === undefined ? undefined : c.startDate || null, dueDate: c.dueDate === undefined ? undefined : c.dueDate || null,
    }), "Saved", (d) => { f.reset(); if (d?.prError) toast.warning(d.prError); });
  };
  const input = (k: "branch" | "prUrl" | "stagingUrl" | "startDate" | "dueDate" | "buildPercent" | "storyPoints", props: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <Input id={`bd-${k}`} disabled={!canEdit} className="h-8 text-[13px]" value={f.v[k]} onChange={(e) => f.set({ [k]: e.target.value })} {...props} />;
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-fg-muted">Design</span><StatusChip status={row.designStatus} />
        <div className="ml-auto flex gap-2">
          {seesUx && <Button asChild size="sm" variant="secondary"><Link href={`/p/${projectKey}/ux/screens/${row.code}`}>Design spec</Link></Button>}
          <Button asChild size="sm" variant="secondary"><Link href={`/p/${projectKey}/frontend/${row.code}`}><GitCompare /> Compare with build</Link></Button>
        </div>
      </div>
      {row.buildStatus === "NOT_STARTED" && !isDesignReady(row.designStatus) && <p className="rounded-lg border border-border bg-bg-subtle px-3 py-2 text-[13px] text-fg-muted">The build can start once this design is approved.</p>}

      <DrawerSection title="Checklist" count={checkedCount(row.checklist)}>
        <ul className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          {CHECKLIST.map(([k, label]) => {
            const allowed = canEdit || (k === "designQa" && canPassDesignQa);
            return <li key={k}><label className={cn("flex items-center gap-2.5 text-[13px]", allowed && "cursor-pointer")}><Checkbox checked={!!row.checklist[k]} disabled={!allowed || pending} onCheckedChange={(v) => act(() => setChecklistItem(projectKey, row.id, k, v === true))} />{label}</label></li>;
          })}
        </ul>
        <p className="mt-3 text-[12px] text-fg-subtle">Each tick updates % complete. All six are needed before a screen can be Done.</p>
      </DrawerSection>

      <DrawerSection title="Build">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status"><Select aria-label="Status" size="sm" disabled={!canEdit} value={f.v.buildStatus} onValueChange={(buildStatus) => f.set({ buildStatus })} options={statusOptions} /></Field>
          <Field label="% complete" id="bd-buildPercent">{input("buildPercent", { type: "number", min: 0, max: 100 })}</Field>
          <Field label="Developer"><OptionalSelect label="Developer" none="Unassigned" disabled={!canEdit} value={f.v.developerId} onChange={(developerId) => f.set({ developerId })} options={personOptions(people)} /></Field>
          {seesSprints && <Field label="Sprint"><OptionalSelect label="Sprint" none="No sprint" disabled={!canEdit} value={f.v.sprintId} onChange={(sprintId) => f.set({ sprintId })} options={sprints.map((s) => ({ value: s.id, label: s.name }))} /></Field>}
          <Field label="Start" id="bd-startDate">{input("startDate", { type: "date" })}</Field>
          <Field label="Due" id="bd-dueDate">{input("dueDate", { type: "date" })}</Field>
          <Field label="Story points" id="bd-storyPoints">{input("storyPoints", { type: "number", min: 0, max: 100 })}</Field>
        </div>
        <div className="mt-3"><Field label="Blockers" id="bd-blockers"><Textarea id="bd-blockers" rows={2} className="min-h-14 text-[13px]" disabled={!canEdit} value={f.v.blockers} onChange={(e) => f.set({ blockers: e.target.value })} placeholder="What’s stopping this, and who can clear it?" /></Field></div>
      </DrawerSection>

      <DrawerSection title="Code">
        <div className="space-y-3">
          <Field label="Pull request" id="bd-prUrl">
            {input("prUrl", { placeholder: "https://github.com/owner/repo/pull/12" })}
            {row.prUrl && <div className="pt-1 text-[13px]"><PrLink url={row.prUrl} status={row.prStatus} /></div>}
          </Field>
          <Field label="Branch" id="bd-branch">{input("branch", { className: "h-8 font-mono text-[12px]", placeholder: "Filled in from the pull request" })}</Field>
          <Field label="Staging link" id="bd-stagingUrl"><div className="flex gap-2">{input("stagingUrl", { placeholder: "https://staging.example.com/alerts" })}{row.stagingUrl && <Button asChild size="icon" variant="ghost"><a href={row.stagingUrl} target="_blank" rel="noreferrer" aria-label="Open staging"><ExternalLink /></a></Button>}</div></Field>
        </div>
      </DrawerSection>

      {apiOptions && (
        <DrawerSection title="APIs it uses" count={row.apis.length} actions={canEdit && <LinkPicker label="APIs" options={apiOptions} selected={row.apis.map((a) => a.id)} onSave={(ids) => act(() => setScreenApis(projectKey, row.id, ids), "Links updated")} />}>
          {row.apis.length ? <ul className="space-y-1.5">{row.apis.map((a) => <li key={a.id} className="flex items-center gap-2 text-[13px]"><Link href={`/p/${projectKey}/backend?open=${a.id}`} className="min-w-0 flex-1 truncate font-mono text-[12px] hover:text-brand hover:underline">{a.method} {a.path}</Link><StatusChip status={a.status} /></li>)}</ul> : <p className="text-[13px] text-fg-subtle">None linked.</p>}
        </DrawerSection>
      )}
      {seesUx && <RecordThread projectKey={projectKey} entityType="SCREEN" entityId={row.id} version={new Date(row.updatedAt).getTime()} />}
      {canEdit && <DrawerFooter><span className="text-[12px] text-fg-subtle">{f.dirty ? "Unsaved changes" : ""}</span><Button size="sm" type="submit" className="ml-auto" disabled={pending || !f.dirty}>{pending ? "Saving…" : "Save changes"}</Button></DrawerFooter>}
    </form>
  );
}
