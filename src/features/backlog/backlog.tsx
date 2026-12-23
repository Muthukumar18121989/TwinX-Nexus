"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { ChevronRight, Layers, ListTree, Plus, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/tabs";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { StatusChip, Pill } from "@/components/patterns/status-chip";
import { EmptyState } from "@/components/patterns/empty-state";
import { saveView } from "@/features/views/actions";
import type { Person } from "@/server/members";
import { cn } from "@/lib/utils";
import { updateBacklogItem, type BacklogKind } from "./actions";
import { NewBacklogDialog } from "./new-dialog";
import { BacklogDrawer } from "./drawer";

export type StoryNode = { id: string; code: string; asA: string; iWant: string; soThat: string; points: number | null; status: string; featureId: string; acceptanceCriteria: string[]; requirements: string[] };
export type FeatureNode = { id: string; code: string; title: string; description: string; status: string; epicId: string; requirements: string[]; stories: StoryNode[] };
export type EpicNode = { id: string; code: string; title: string; description: string; status: string; ownerId: string | null; requirements: string[]; features: FeatureNode[] };
export type BacklogData = EpicNode[];
export type Me = { id: string; name: string | null; email: string; image: string | null };
type Open = { kind: BacklogKind; id: string } | null;
export type CreateTarget = { kind: BacklogKind; parentId?: string } | null;

type StoryRow = StoryNode & { story: string; feature: string; epic: string; epicId: string };

export function BacklogView(props: {
  projectKey: string; epics: BacklogData; requirements: { id: string; label: string }[]; people: Person[];
  canEdit: boolean; canApprove: boolean; me: Me; savedViews: SavedViewDef[]; initialOpen: string | null; initialView: "tree" | "table";
}) {
  const { projectKey, epics, canEdit } = props;
  const router = useRouter();
  const [view, setView] = React.useState<"tree" | "table">(props.initialView);
  const [open, setOpenState] = React.useState<Open>(() => {
    const [k, id] = (props.initialOpen ?? "").split(":");
    return k && id ? { kind: k as BacklogKind, id } : null;
  });
  const [create, setCreate] = React.useState<CreateTarget>(null);

  const sync = (o: Open, v = view) => {
    const url = new URL(window.location.href);
    if (o) url.searchParams.set("open", `${o.kind}:${o.id}`); else url.searchParams.delete("open");
    if (v === "table") url.searchParams.set("view", "table"); else url.searchParams.delete("view");
    window.history.replaceState(null, "", url);
  };
  const setOpen = (o: Open) => { setOpenState(o); sync(o); };

  const features = epics.flatMap((e) => e.features.map((f) => ({ ...f, epicTitle: e.title, epicCode: e.code })));
  const stories: StoryRow[] = features.flatMap((f) => f.stories.map((s) => ({ ...s, story: `As a ${s.asA}, I want ${s.iWant}`, feature: `${f.code} · ${f.title}`, epic: `${f.epicCode} · ${f.epicTitle}`, epicId: f.epicId })));

  const totals = { epics: epics.length, features: features.length, stories: stories.length, points: stories.reduce((a, s) => a + (s.points ?? 0), 0) };

  const columns = React.useMemo<ColumnDef<StoryRow, unknown>[]>(() => [
    { accessorKey: "code", header: "ID", size: 130, meta: { label: "ID" }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{getValue() as string}</span> },
    {
      accessorKey: "story", header: "Story", size: 420, meta: { label: "Story" },
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="truncate font-medium">I want {row.original.iWant}</p>
          <p className="truncate text-[12px] text-fg-muted">As a {row.original.asA}, so that {row.original.soThat}</p>
        </div>
      ),
    },
    { accessorKey: "status", header: "Status", size: 150, meta: { label: "Status", filter: "select" }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
    { accessorKey: "points", header: "Points", size: 90, meta: { label: "Points", editor: { type: "number" } }, cell: ({ getValue }) => <span className="tabular-nums">{(getValue() as number | null) ?? <span className="text-fg-subtle">—</span>}</span> },
    { accessorKey: "feature", header: "Feature", size: 220, meta: { label: "Feature", filter: "select" } },
    { accessorKey: "epic", header: "Epic", size: 220, meta: { label: "Epic", filter: "select" } },
    { id: "ac", accessorFn: (r) => r.acceptanceCriteria.length, header: "Criteria", size: 90, meta: { label: "Acceptance criteria" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{getValue() as number}</span> },
    { id: "reqs", accessorFn: (r) => r.requirements.join(", "), header: "Requirements", size: 180, meta: { label: "Requirements" }, cell: ({ getValue }) => <span className="truncate font-mono text-[12px] text-fg-muted">{(getValue() as string) || "—"}</span> },
  ], []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented aria-label="Backlog view" value={view} onChange={(v) => { setView(v); sync(open, v); }} options={[{ value: "tree", label: "Tree", icon: <ListTree /> }, { value: "table", label: "Stories table", icon: <Table2 /> }]} />
        <p className="text-[13px] text-fg-muted">{plural(totals.epics, "epic")} · {plural(totals.features, "feature")} · {plural(totals.stories, "story", "stories")} · {plural(totals.points, "point")}</p>
        {canEdit && (
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="secondary" disabled={!features.length} onClick={() => setCreate({ kind: "USER_STORY" })}><Plus /> Story</Button>
            <Button size="sm" onClick={() => setCreate({ kind: "EPIC" })}><Plus /> New epic</Button>
          </div>
        )}
      </div>

      {view === "tree" ? (
        epics.length ? (
          <div className="space-y-3">
            {epics.map((e) => <EpicCard key={e.id} epic={e} canEdit={canEdit} onOpen={setOpen} onCreate={setCreate} />)}
          </div>
        ) : (
          <EmptyState
            title="No epics yet"
            description={canEdit ? "Break the product into epics, then features, then user stories. Link each one back to the requirements it delivers." : "Epics, features and stories added by the BA team will appear here."}
            action={canEdit && <Button onClick={() => setCreate({ kind: "EPIC" })}><Plus /> New epic</Button>}
          />
        )
      ) : (
        <DataTable
          tableKey={`stories-${projectKey}`}
          exportName={`${projectKey}-user-stories`}
          data={stories}
          columns={columns}
          getRowId={(r) => r.id}
          onRowClick={(r) => setOpen({ kind: "USER_STORY", id: r.id })}
          canEdit={canEdit}
          onCellEdit={async (row, col, value) => {
            const r = await updateBacklogItem(projectKey, "USER_STORY", row.id, { [col]: col === "points" ? (value === "" || value === null ? null : Number(value)) : value });
            if (!r.ok) throw new Error(r.error);
            router.refresh();
          }}
          savedViews={props.savedViews}
          onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "stories", name, shared, state }); router.refresh(); }}
          emptyState={<EmptyState title="No user stories yet" description="Add stories under a feature in the tree view." />}
        />
      )}

      {canEdit && (
        <NewBacklogDialog
          target={create}
          onClose={() => setCreate(null)}
          projectKey={projectKey}
          epics={epics}
          people={props.people}
          me={props.me}
          onCreated={(kind, id) => { router.refresh(); setOpen({ kind, id }); toast.success("Created"); }}
        />
      )}
      <BacklogDrawer
        projectKey={projectKey}
        open={open}
        onClose={() => setOpen(null)}
        epics={epics}
        requirementOptions={props.requirements}
        people={props.people}
        canEdit={canEdit}
        canApprove={props.canApprove}
        me={props.me}
        onCreate={setCreate}
      />
    </div>
  );
}

function EpicCard({ epic, canEdit, onOpen, onCreate }: { epic: EpicNode; canEdit: boolean; onOpen: (o: Open) => void; onCreate: (t: CreateTarget) => void }) {
  const [expanded, setExpanded] = React.useState(true);
  const stories = epic.features.reduce((a, f) => a + f.stories.length, 0);
  const done = epic.features.reduce((a, f) => a + f.stories.filter((s) => s.status === "APPROVED").length, 0);
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      <header className="flex items-center gap-3 px-4 py-3">
        <button type="button" aria-label={expanded ? `Collapse ${epic.code}` : `Expand ${epic.code}`} aria-expanded={expanded} onClick={() => setExpanded((x) => !x)} className="rounded p-0.5 text-fg-subtle hover:bg-surface-hover hover:text-fg">
          <ChevronRight className={cn("size-4 transition-transform", expanded && "rotate-90")} />
        </button>
        <span className="grid size-7 place-items-center rounded-md bg-brand-soft text-brand-soft-fg"><Layers className="size-4" /></span>
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen({ kind: "EPIC", id: epic.id })}>
          <span className="flex items-center gap-2">
            <span className="font-mono text-[12px] text-fg-muted">{epic.code}</span>
            <span className="truncate font-semibold hover:underline">{epic.title}</span>
          </span>
          {epic.description && <span className="block truncate text-[12px] text-fg-muted">{epic.description}</span>}
        </button>
        <span className="hidden text-[12px] text-fg-muted sm:block">{plural(epic.features.length, "feature")} · {done}/{plural(stories, "story", "stories")} approved</span>
        {epic.requirements.length > 0 && <Pill tone="info">{epic.requirements.length} req</Pill>}
        <StatusChip status={epic.status} />
        {canEdit && <Button size="sm" variant="ghost" className="h-7" onClick={() => onCreate({ kind: "FEATURE", parentId: epic.id })}><Plus /> Feature</Button>}
      </header>
      {expanded && (
        <div className="border-t border-border bg-bg-subtle/60">
          {epic.features.length === 0 && <p className="px-12 py-3 text-[13px] text-fg-subtle">No features yet.</p>}
          {epic.features.map((f) => (
            <div key={f.id} className="border-b border-border last:border-b-0">
              <div className="flex items-center gap-3 py-2 pl-12 pr-4">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen({ kind: "FEATURE", id: f.id })}>
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-[12px] text-fg-muted">{f.code}</span>
                    <span className="truncate text-[13px] font-medium hover:underline">{f.title}</span>
                  </span>
                </button>
                <span className="text-[12px] text-fg-muted">{plural(f.stories.length, "story", "stories")} · {f.stories.reduce((a, s) => a + (s.points ?? 0), 0)} pts</span>
                <StatusChip status={f.status} />
                {canEdit && <Button size="sm" variant="ghost" className="h-7" onClick={() => onCreate({ kind: "USER_STORY", parentId: f.id })}><Plus /> Story</Button>}
              </div>
              {f.stories.length > 0 && (
                <ul className="pb-2">
                  {f.stories.map((s) => (
                    <li key={s.id}>
                      <button type="button" onClick={() => onOpen({ kind: "USER_STORY", id: s.id })} className="flex w-full items-center gap-3 py-1.5 pl-20 pr-4 text-left hover:bg-surface-hover">
                        <span className="font-mono text-[11px] text-fg-subtle">{s.code}</span>
                        <span className="min-w-0 flex-1 truncate text-[13px]"><span className="text-fg-muted">As a {s.asA}, </span>I want {s.iWant}</span>
                        {s.points != null && <span className="rounded bg-surface px-1.5 text-[11px] tabular-nums text-fg-muted ring-1 ring-border">{s.points}</span>}
                        <StatusChip status={s.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
