"use client";
import * as React from "react";
import { toast } from "sonner";
import { Trash2, UserPlus } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ROLE_LABEL, ROLES } from "@/server/rbac/modules";
import { addMember, changeMemberRole, removeMember } from "./actions";

export type MemberRow = { id: string; role: string; user: { id: string; name: string | null; email: string; image: string | null } };

export function MembersEditor({
  projectId, members, users, disabled,
}: { projectId: string; members: MemberRow[]; users: { id: string; name: string | null; email: string }[]; disabled?: boolean }) {
  const [list, setList] = React.useState(members);
  const [userId, setUserId] = React.useState("");
  const [role, setRole] = React.useState("BA");
  const [pending, start] = React.useTransition();
  React.useEffect(() => setList(members), [members]);
  const available = users.filter((u) => !list.some((m) => m.user.id === u.id));

  return (
    <div className="space-y-4">
      {!disabled && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-bg-subtle p-3">
          <div className="min-w-48 flex-1">
            <Select value={userId} onValueChange={setUserId} placeholder="Choose a person…" aria-label="Person" size="sm"
              options={available.map((u) => ({ value: u.id, label: u.name ? `${u.name} · ${u.email}` : u.email }))} />
          </div>
          <div className="w-44">
            <Select value={role} onValueChange={setRole} aria-label="Role" size="sm" options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />
          </div>
          <Button
            size="sm"
            disabled={!userId || pending}
            onClick={() =>
              start(async () => {
                const r = await addMember(projectId, userId, role as never);
                if (r.ok) {
                  const u = users.find((x) => x.id === userId)!;
                  setList((l) => [...l, { id: `tmp-${userId}`, role, user: { ...u, image: null } }]);
                  setUserId("");
                  toast.success("Member added");
                } else toast.error(r.error);
              })
            }
          >
            <UserPlus /> Add
          </Button>
        </div>
      )}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {list.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-fg-muted">No members yet.</li>}
        {list.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
            <Avatar name={m.user.name} email={m.user.email} image={m.user.image} size={28} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium">{m.user.name ?? m.user.email}</div>
              <div className="truncate text-[12px] text-fg-muted">{m.user.email}</div>
            </div>
            <div className="w-44">
              <Select
                size="sm"
                value={m.role}
                disabled={disabled || m.id.startsWith("tmp-")}
                aria-label={`Role for ${m.user.email}`}
                options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
                onValueChange={(v) =>
                  start(async () => {
                    setList((l) => l.map((x) => (x.id === m.id ? { ...x, role: v } : x)));
                    const r = await changeMemberRole(m.id, v as never);
                    r.ok ? toast.success(`Role changed to ${ROLE_LABEL[v as keyof typeof ROLE_LABEL]}`) : toast.error(r.error);
                  })
                }
              />
            </div>
            {!disabled && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${m.user.email}`}
                disabled={m.id.startsWith("tmp-")}
                onClick={() =>
                  start(async () => {
                    setList((l) => l.filter((x) => x.id !== m.id));
                    const r = await removeMember(m.id);
                    r.ok ? toast.success("Member removed") : toast.error(r.error);
                  })
                }
              >
                <Trash2 />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
