"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { motion } from "motion/react";
import { CalendarClock, FolderPlus, LayoutGrid, Rocket, Rows3, Monitor } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { Segmented } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { StatusChip, Pill } from "@/components/patterns/status-chip";
import { ProgressBar } from "@/components/patterns/progress";
import { EmptyState } from "@/components/patterns/empty-state";
import { ProjectMark } from "@/components/shell/logo";
import { STATUS } from "@/lib/status";
import { formatDate, timeAgo } from "@/lib/utils";
import { ROLE_SHORT } from "@/server/rbac/modules";
import type { Summary } from "./queries";

type Person = { id: string; name: string | null; email: string; image: string | null };
export type ProjectRow = Summary & {
  id: string; key: string; name: string; description: string | null; color: string | null; phase: string;
  owner: Person | null; ownerName: string; myRole: string | null; team: Person[]; sprintName: string | null; lastDeployLabel: string | null; updatedAt: Date;
};

export function ProjectsDashboard({ rows, userName, isAdmin }: { rows: ProjectRow[]; userName: string; isAdmin: boolean }) {
  const [view, setView] = React.useState<"cards" | "table">("cards");
  const router = useRouter();
  React.useEffect(() => {
    try {
      const v = localStorage.getItem("tx-projects-view");
      if (v === "table" || v === "cards") setView(v);
    } catch {}
  }, []);
  const changeView = (v: "cards" | "table") => {
    setView(v);
    try { localStorage.setItem("tx-projects-view", v); } catch {}
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const columns = React.useMemo<ColumnDef<ProjectRow, unknown>[]>(
    () => [
      { accessorKey: "name", header: "Project", size: 240, meta: { label: "Project" }, cell: ({ row }) => <span className="flex items-center gap-2.5"><ProjectMark name={row.original.name} color={row.original.color} />{row.original.name}</span> },
      { accessorKey: "ownerName", header: "Owner", size: 170, meta: { label: "Owner", filter: "select" }, cell: ({ row }) => row.original.owner ? <span className="flex items-center gap-2"><Avatar {...row.original.owner} size={20} />{row.original.ownerName}</span> : "—" },
      { accessorKey: "phase", header: "Phase", size: 140, meta: { label: "Phase", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v) }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
      { accessorKey: "progress", header: "Progress", size: 170, meta: { label: "Progress", exportValue: (r) => `${(r as ProjectRow).progress}%` }, cell: ({ getValue }) => <ProgressBar value={getValue() as number} /> },
      { id: "screens", accessorFn: (r) => r.screensBuilt, header: "Screens done", size: 120, meta: { label: "Screens done", exportValue: (r) => `${(r as ProjectRow).screensBuilt}/${(r as ProjectRow).screensTotal}` }, cell: ({ row }) => <span className="tabular-nums">{row.original.screensBuilt}<span className="text-fg-subtle">/{row.original.screensTotal}</span></span> },
      { accessorKey: "sprintName", header: "Current sprint", size: 150, meta: { label: "Current sprint" }, cell: ({ getValue }) => (getValue() as string) ?? <span className="text-fg-subtle">None active</span> },
      { accessorKey: "lastDeployLabel", header: "Last deployment", size: 170, meta: { label: "Last deployment" }, cell: ({ row }) => row.original.lastDeployment ? <span className="flex items-center gap-2"><span className="font-mono text-[12px]">{row.original.lastDeployLabel}</span><span className="text-[12px] text-fg-subtle">{timeAgo(row.original.lastDeployment.at)}</span></span> : <span className="text-fg-subtle">—</span> },
      { id: "team", accessorFn: (r) => r.team.length, header: "Team", size: 130, meta: { label: "Team" }, cell: ({ row }) => <AvatarStack people={row.original.team} size={22} /> },
      { accessorKey: "myRole", header: "My role", size: 100, meta: { label: "My role", filter: "select" }, cell: ({ getValue }) => getValue() ? <Pill>{ROLE_SHORT[getValue() as keyof typeof ROLE_SHORT]}</Pill> : <Pill tone="brand">Admin</Pill> },
    ],
    [],
  );

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="hero-surface -mx-4 mb-8 rounded-xl border border-border px-6 py-7 sm:mx-0">
        <p className="text-[13px] font-medium text-fg-muted">{greeting}, {userName.split(" ")[0]}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Your projects</h1>
        <p className="mt-1 text-sm text-fg-muted">
          {rows.length} active project{rows.length === 1 ? "" : "s"} · {rows.reduce((n, r) => n + r.screensTotal, 0)} screens tracked ·{" "}
          {rows.filter((r) => r.sprint).length} sprint{rows.filter((r) => r.sprint).length === 1 ? "" : "s"} running
        </p>
      </div>

      <div className="mb-4 flex items-center justify-between gap-3">
        <Segmented
          aria-label="Layout"
          value={view}
          onChange={changeView}
          options={[
            { value: "cards", label: "Cards", icon: <LayoutGrid /> },
            { value: "table", label: "Table", icon: <Rows3 /> },
          ]}
        />
        {isAdmin && (
          <Button size="sm" asChild>
            <Link href="/admin/projects?new=1"><FolderPlus /> New project</Link>
          </Button>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description={isAdmin ? "Create the first project, then invite your team and assign their roles." : "An admin needs to add you to a project. You’ll get a notification when they do."}
          action={isAdmin && <Button asChild><Link href="/admin/projects?new=1"><FolderPlus /> Create project</Link></Button>}
        />
      ) : view === "cards" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((p, i) => (
            <motion.div key={p.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.25 }}>
              <ProjectCard p={p} />
            </motion.div>
          ))}
        </div>
      ) : (
        <DataTable tableKey="projects" data={rows} columns={columns} getRowId={(r) => r.id} onRowClick={(r) => router.push(`/p/${r.key}/overview`)} exportName="projects" />
      )}
    </div>
  );
}

function ProjectCard({ p }: { p: ProjectRow }) {
  return (
    <Link
      href={`/p/${p.key}/overview`}
      className="group flex h-full flex-col rounded-xl border border-border bg-surface p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
    >
      <div className="flex items-start gap-3">
        <ProjectMark name={p.name} color={p.color} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-[15px] font-semibold tracking-tight">{p.name}</h2>
            <span className="font-mono text-[11px] text-fg-subtle">{p.key}</span>
          </div>
          <p className="mt-0.5 line-clamp-1 text-[13px] text-fg-muted">{p.description ?? "No description"}</p>
        </div>
        <StatusChip status={p.phase} />
      </div>

      <div className="mt-5">
        <div className="mb-1.5 flex justify-between text-[12px] text-fg-muted">
          <span>Overall progress</span>
        </div>
        <ProgressBar value={p.progress} label={`${p.name} progress`} />
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-border pt-4 text-[12px]">
        <div>
          <dt className="flex items-center gap-1 text-fg-subtle"><Monitor className="size-3.5" /> Screens</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{p.screensBuilt}<span className="text-fg-subtle">/{p.screensTotal}</span></dd>
        </div>
        <div className="min-w-0">
          <dt className="flex items-center gap-1 text-fg-subtle"><CalendarClock className="size-3.5" /> Sprint</dt>
          <dd className="mt-0.5 truncate font-medium">{p.sprint ? p.sprint.name : "—"}</dd>
          {p.sprint && <dd className="text-fg-subtle">ends {formatDate(p.sprint.endDate)}</dd>}
        </div>
        <div className="min-w-0">
          <dt className="flex items-center gap-1 text-fg-subtle"><Rocket className="size-3.5" /> Last deploy</dt>
          <dd className="mt-0.5 truncate font-mono font-medium">{p.lastDeployment ? p.lastDeployment.version : "—"}</dd>
          {p.lastDeployment && <dd className="text-fg-subtle">{p.lastDeployment.environment} · {timeAgo(p.lastDeployment.at)}</dd>}
        </div>
      </dl>

      <div className="mt-auto flex items-center justify-between pt-5">
        <AvatarStack people={p.team} size={24} max={5} />
        <span className="text-[12px] text-fg-subtle">{p.myRole ? `You: ${ROLE_SHORT[p.myRole as keyof typeof ROLE_SHORT]}` : "Admin"}</span>
      </div>
    </Link>
  );
}
