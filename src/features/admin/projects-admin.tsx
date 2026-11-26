"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Archive, ArchiveRestore, ExternalLink, FolderPlus } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Sheet } from "@/components/ui/sheet";
import { AvatarStack } from "@/components/ui/avatar";
import { StatusChip } from "@/components/patterns/status-chip";
import { ProjectMark } from "@/components/shell/logo";
import { STATUS } from "@/lib/status";
import { formatDate } from "@/lib/utils";
import { createProject, setProjectArchived, updateProject } from "./actions";
import { MembersEditor, type MemberRow } from "./members-editor";

export const PHASES = ["DISCOVERY", "REQUIREMENTS", "DESIGN", "DEVELOPMENT", "TESTING", "RELEASE", "LIVE"];
export const PROJECT_COLORS = ["#5b5bd6", "#0e9f6e", "#d97706", "#e5484d", "#0891b2", "#a855f7", "#475569"];

type Row = {
  id: string; key: string; name: string; description: string | null; phase: string; color: string | null; owner: string; ownerId: string | null;
  status: string; memberCount: number; members: MemberRow[]; createdAt: Date;
};
type U = { id: string; name: string | null; email: string };

export function ProjectsAdmin({ rows, users, openNew }: { rows: Row[]; users: U[]; openNew: boolean }) {
  const [createOpen, setCreateOpen] = React.useState(openNew);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const open = rows.find((r) => r.id === openId) ?? null;
  const router = useRouter();

  const columns = React.useMemo<ColumnDef<Row, unknown>[]>(
    () => [
      {
        accessorKey: "name", header: "Project", size: 260, meta: { label: "Project" },
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5">
            <ProjectMark name={row.original.name} color={row.original.color} />
            <span className="truncate">{row.original.name}</span>
          </div>
        ),
      },
      { accessorKey: "key", header: "Key", size: 90, meta: { label: "Key" }, cell: ({ getValue }) => <span className="font-mono text-[12px] text-fg-muted">{getValue() as string}</span> },
      {
        accessorKey: "phase", header: "Phase", size: 150,
        meta: { label: "Phase", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v), editor: { type: "select", options: PHASES.map((p) => ({ value: p, label: STATUS[p].label })) } },
        cell: ({ getValue }) => <StatusChip status={getValue() as string} />,
      },
      { accessorKey: "owner", header: "Owner", size: 160, meta: { label: "Owner", filter: "select" } },
      {
        id: "team", accessorKey: "memberCount", header: "Team", size: 140, meta: { label: "Team" },
        cell: ({ row }) => <AvatarStack people={row.original.members.map((m) => m.user)} size={22} />,
      },
      { accessorKey: "status", header: "Status", size: 120, meta: { label: "Status", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v) }, cell: ({ getValue }) => <StatusChip status={getValue() as string} /> },
      { accessorKey: "createdAt", header: "Created", size: 120, sortingFn: "datetime", meta: { label: "Created" }, cell: ({ getValue }) => <span className="text-fg-muted">{formatDate(getValue() as Date, { day: "numeric", month: "short", year: "numeric" })}</span> },
    ],
    [],
  );

  return (
    <>
      <DataTable
        tableKey="admin-projects"
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        onRowClick={(r) => setOpenId(r.id)}
        canEdit
        onCellEdit={async (row, col, value) => {
          if (col !== "phase") return;
          const r = await updateProject(row.id, { phase: value as string });
          if (!r.ok) throw new Error(r.error);
          toast.success(`${row.name} moved to ${STATUS[value as string].label}`);
        }}
        toolbar={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <FolderPlus /> New project
          </Button>
        }
        bulkActions={[
          {
            label: "Archive",
            icon: <Archive />,
            run: async (sel) => {
              await Promise.all(sel.map((r) => setProjectArchived(r.id, true)));
              toast.success(`Archived ${sel.length} project(s)`);
              router.refresh();
            },
          },
        ]}
      />
      <CreateProjectDialog open={createOpen} onOpenChange={setCreateOpen} users={users} />
      <Sheet
        open={!!open}
        onOpenChange={(o) => !o && setOpenId(null)}
        title={open?.name ?? ""}
        subtitle={open ? `${open.key} · ${open.memberCount} member${open.memberCount === 1 ? "" : "s"}` : ""}
        actions={
          open && (
            <Button variant="secondary" size="sm" onClick={() => router.push(`/p/${open.key}/overview`)}>
              <ExternalLink /> Open
            </Button>
          )
        }
        width={620}
      >
        {open && <ProjectDetail project={open} users={users} />}
      </Sheet>
    </>
  );
}

function ProjectDetail({ project, users }: { project: Row; users: U[] }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <div className="space-y-8">
      <ProjectForm project={project} users={users} />
      <section>
        <h4 className="mb-3 text-sm font-semibold">Members and roles</h4>
        <MembersEditor projectId={project.id} members={project.members} users={users} disabled={project.status === "ARCHIVED"} />
      </section>
      <section className="rounded-lg border border-border p-4">
        <h4 className="text-sm font-semibold">{project.status === "ARCHIVED" ? "Restore project" : "Archive project"}</h4>
        <p className="mt-1 text-[13px] text-fg-muted">
          {project.status === "ARCHIVED"
            ? "Members will see it again and can edit."
            : "The project becomes read-only and is hidden from members’ dashboards. Nothing is deleted."}
        </p>
        <Button
          className="mt-3"
          variant={project.status === "ARCHIVED" ? "secondary" : "danger"}
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await setProjectArchived(project.id, project.status !== "ARCHIVED");
              r.ok ? toast.success(project.status === "ARCHIVED" ? "Project restored" : "Project archived") : toast.error(r.error);
              router.refresh();
            })
          }
        >
          {project.status === "ARCHIVED" ? <ArchiveRestore /> : <Archive />} {project.status === "ARCHIVED" ? "Restore" : "Archive"}
        </Button>
      </section>
    </div>
  );
}

export function ProjectForm({ project, users }: { project: Omit<Row, "members" | "memberCount" | "createdAt" | "owner" | "status"> & { status?: string }; users: U[] }) {
  const router = useRouter();
  const [name, setName] = React.useState(project.name);
  const [description, setDescription] = React.useState(project.description ?? "");
  const [phase, setPhase] = React.useState(project.phase);
  const [ownerId, setOwnerId] = React.useState(project.ownerId ?? "");
  const [color, setColor] = React.useState(project.color ?? PROJECT_COLORS[0]);
  const [pending, start] = React.useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateProject(project.id, { name, description, phase, ownerId: ownerId || undefined, color });
          r.ok ? toast.success("Project saved") : toast.error(r.error);
          router.refresh();
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="p-name">Name</Label>
          <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="p-desc">Description</Label>
          <Textarea id="p-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        </div>
        <div className="space-y-1.5">
          <Label>Phase</Label>
          <Select value={phase} onValueChange={setPhase} aria-label="Phase" options={PHASES.map((p) => ({ value: p, label: STATUS[p].label }))} />
        </div>
        <div className="space-y-1.5">
          <Label>Owner</Label>
          <Select value={ownerId} onValueChange={setOwnerId} aria-label="Owner" options={users.map((u) => ({ value: u.id, label: u.name ?? u.email }))} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Colour</Label>
          <div className="flex gap-2">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className="size-7 rounded-md ring-offset-2 ring-offset-surface transition data-[on=true]:ring-2 data-[on=true]:ring-fg"
                data-on={color === c}
                style={{ background: c }}
                aria-label={`Colour ${c}`}
                aria-pressed={color === c}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button>
      </div>
    </form>
  );
}

function CreateProjectDialog({ open, onOpenChange, users }: { open: boolean; onOpenChange: (o: boolean) => void; users: U[] }) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [key, setKey] = React.useState("");
  const [keyTouched, setKeyTouched] = React.useState(false);
  const [description, setDescription] = React.useState("");
  const [ownerId, setOwnerId] = React.useState("");
  const [pending, start] = React.useTransition();

  React.useEffect(() => {
    if (!keyTouched) setKey(name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 5).toUpperCase() || "");
  }, [name, keyTouched]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New project" description="Everything — documents, screens, sprints, releases — will live inside this project.">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await createProject({ name, key, description, ownerId: ownerId || undefined, color: PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)] });
              if (r.ok) {
                toast.success(`Created ${name}`);
                onOpenChange(false);
                router.push(`/p/${r.data!.key}/settings`);
              } else toast.error(r.error);
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
            <div className="space-y-1.5">
              <Label htmlFor="np-name">Name</Label>
              <Input id="np-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Asset Monitoring" autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="np-key">Key</Label>
              <Input id="np-key" required value={key} onChange={(e) => { setKeyTouched(true); setKey(e.target.value.toUpperCase()); }} className="font-mono" maxLength={8} />
            </div>
          </div>
          <p className="-mt-2 text-[12px] text-fg-muted">The key prefixes IDs, e.g. {key || "KEY"}-REQ-001.</p>
          <div className="space-y-1.5">
            <Label htmlFor="np-desc">Description</Label>
            <Textarea id="np-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="Optional" />
          </div>
          <div className="space-y-1.5">
            <Label>Owner</Label>
            <Select value={ownerId} onValueChange={setOwnerId} placeholder="You" aria-label="Owner" options={users.map((u) => ({ value: u.id, label: u.name ?? u.email }))} />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create project"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
