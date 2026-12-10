"use client";
import * as React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Copy, Crown, Shield, ShieldOff, UserPlus, UserX, UserCheck } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Sheet } from "@/components/ui/sheet";
import { StatusChip, Pill } from "@/components/patterns/status-chip";
import { STATUS } from "@/lib/status";
import { timeAgo } from "@/lib/utils";
import { ROLE_LABEL, ROLES } from "@/server/rbac/modules";
import { inviteUser, setUserActive, setUserAdmin, setUserProjectHead } from "./actions";

type Row = {
  id: string; name: string | null; email: string; image: string | null; isAdmin: boolean; isProjectHead: boolean; status: string;
  projects: string[]; projectCount: number; lastLogin: Date | null; isSelf: boolean;
};

export function UsersTable({ rows, projects }: { rows: Row[]; projects: { id: string; name: string }[] }) {
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [open, setOpen] = React.useState<Row | null>(null);

  const columns = React.useMemo<ColumnDef<Row, unknown>[]>(
    () => [
      {
        id: "name",
        accessorFn: (r) => r.name ?? r.email,
        header: "Name",
        size: 240,
        meta: { label: "Name" },
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5">
            <Avatar name={row.original.name} email={row.original.email} image={row.original.image} size={24} />
            <span className="truncate">{row.original.name ?? "—"}</span>
            {row.original.isSelf && <Pill>You</Pill>}
          </div>
        ),
      },
      { accessorKey: "email", header: "Email", size: 240, meta: { label: "Email" }, cell: ({ getValue }) => <span className="text-fg-muted">{getValue() as string}</span> },
      {
        id: "access",
        accessorFn: (r) => (r.isAdmin ? "Admin" : r.isProjectHead ? "Project Head" : "Member"),
        header: "Access",
        size: 130,
        meta: { label: "Access", filter: "select" },
        cell: ({ getValue }) =>
          getValue() === "Admin" ? <Pill tone="brand">Admin</Pill> : getValue() === "Project Head" ? <Pill tone="info">Project Head</Pill> : <span className="text-fg-muted">Member</span>,
      },
      {
        accessorKey: "status",
        header: "Status",
        size: 140,
        meta: { label: "Status", filter: "select", groupLabel: (v) => STATUS[String(v)]?.label ?? String(v) },
        cell: ({ getValue }) => <StatusChip status={getValue() as string} />,
      },
      { accessorKey: "projectCount", header: "Projects", size: 100, meta: { label: "Projects" }, cell: ({ getValue }) => <span className="tabular-nums">{getValue() as number}</span> },
      {
        accessorKey: "lastLogin",
        header: "Last sign-in",
        size: 140,
        meta: { label: "Last sign-in" },
        sortingFn: "datetime",
        cell: ({ getValue }) => <span className="text-fg-muted">{getValue() ? timeAgo(getValue() as Date) : "Never"}</span>,
      },
    ],
    [],
  );

  return (
    <>
      <DataTable
        tableKey="admin-users"
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        onRowClick={setOpen}
        toolbar={
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <UserPlus /> Invite user
          </Button>
        }
        bulkActions={[
          {
            label: "Deactivate",
            icon: <UserX />,
            variant: "danger",
            run: async (sel) => {
              const results = await Promise.all(sel.filter((r) => !r.isSelf).map((r) => setUserActive(r.id, false)));
              const failed = results.filter((r) => !r.ok).length;
              failed ? toast.error(`${failed} could not be deactivated`) : toast.success(`Deactivated ${results.length} user(s)`);
            },
          },
        ]}
      />
      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} projects={projects} />
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={open?.name ?? open?.email ?? ""} subtitle={open?.email}>
        {open && <UserDetail user={open} onDone={() => setOpen(null)} />}
      </Sheet>
    </>
  );
}

function UserDetail({ user, onDone }: { user: Row; onDone: () => void }) {
  const [pending, start] = React.useTransition();
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Avatar name={user.name} email={user.email} image={user.image} size={48} />
        <div>
          <StatusChip status={user.status} />
          <div className="mt-1 text-[12px] text-fg-muted">Last sign-in {user.lastLogin ? timeAgo(user.lastLogin) : "never"}</div>
        </div>
      </div>
      <section>
        <h4 className="mb-2 text-[12px] font-medium uppercase tracking-wide text-fg-subtle">Project roles</h4>
        {user.projects.length ? (
          <ul className="space-y-1 text-[13px]">
            {user.projects.map((p) => (
              <li key={p} className="rounded-md bg-bg-subtle px-3 py-2">{p}</li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-fg-muted">Not a member of any project. Add them from Admin → Projects.</p>
        )}
      </section>
      <section className="flex flex-wrap gap-2 border-t border-border pt-5">
        <Button
          variant="secondary"
          disabled={pending || user.isSelf}
          onClick={() =>
            start(async () => {
              const r = await setUserAdmin(user.id, !user.isAdmin);
              r.ok ? toast.success(user.isAdmin ? "Admin access removed" : "Admin access granted") : toast.error(r.error);
              onDone();
            })
          }
        >
          {user.isAdmin ? <ShieldOff /> : <Shield />} {user.isAdmin ? "Remove admin" : "Make admin"}
        </Button>
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await setUserProjectHead(user.id, !user.isProjectHead);
              r.ok ? toast.success(user.isProjectHead ? "Project Head removed" : "Made Project Head") : toast.error(r.error);
              onDone();
            })
          }
        >
          <Crown /> {user.isProjectHead ? "Remove Project Head" : "Make Project Head"}
        </Button>
        <Button
          variant={user.status === "ACTIVE_USER" ? "danger" : "secondary"}
          disabled={pending || user.isSelf}
          onClick={() =>
            start(async () => {
              const r = await setUserActive(user.id, user.status !== "ACTIVE_USER");
              r.ok ? toast.success("Saved") : toast.error(r.error);
              onDone();
            })
          }
        >
          {user.status === "ACTIVE_USER" ? <UserX /> : <UserCheck />} {user.status === "ACTIVE_USER" ? "Deactivate" : "Activate"}
        </Button>
      </section>
    </div>
  );
}

function InviteDialog({ open, onOpenChange, projects }: { open: boolean; onOpenChange: (o: boolean) => void; projects: { id: string; name: string }[] }) {
  const [email, setEmail] = React.useState("");
  const [name, setName] = React.useState("");
  const [isAdmin, setIsAdmin] = React.useState(false);
  const [projectId, setProjectId] = React.useState<string>("none");
  const [role, setRole] = React.useState<string>("BA");
  const [link, setLink] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();

  React.useEffect(() => {
    if (!open) {
      setEmail(""); setName(""); setIsAdmin(false); setProjectId("none"); setLink(null);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Invite a teammate" description="They’ll get a link to set a password, or can sign in with Google or Microsoft using this email.">
        {link ? (
          <div className="space-y-3">
            <p className="text-[13px] text-fg-muted">Invite created. Send them this link (valid for 7 days):</p>
            <div className="flex gap-2">
              <Input readOnly value={link.startsWith("http") ? link : `${window.location.origin}${link}`} aria-label="Invite link" />
              <Button
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(link.startsWith("http") ? link : `${window.location.origin}${link}`);
                  toast.success("Link copied");
                }}
              >
                <Copy /> Copy
              </Button>
            </div>
            <div className="flex justify-end pt-2">
              <Button onClick={() => onOpenChange(false)}>Done</Button>
            </div>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await inviteUser({ email, name, isAdmin, projectId: projectId === "none" ? undefined : projectId, role: role as never });
                if (r.ok) {
                  setLink(r.data!.link);
                  toast.success(`Invited ${email}`);
                } else toast.error(r.error);
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="inv-email">Email</Label>
                <Input id="inv-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-name">Name</Label>
                <Input id="inv-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" />
              </div>
              <div className="space-y-1.5">
                <Label>Add to project</Label>
                <Select value={projectId} onValueChange={setProjectId} aria-label="Project" options={[{ value: "none", label: "No project yet" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} />
              </div>
              <div className="space-y-1.5">
                <Label>Role in that project</Label>
                <Select value={role} onValueChange={setRole} disabled={projectId === "none"} aria-label="Role" options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />
              </div>
            </div>
            <label className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
              <span>
                <span className="block text-[13px] font-medium">Workspace admin</span>
                <span className="text-[12px] text-fg-muted">Can manage users, projects, permissions and integrations.</span>
              </span>
              <Switch checked={isAdmin} onCheckedChange={setIsAdmin} aria-label="Workspace admin" />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? "Inviting…" : "Send invite"}</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
