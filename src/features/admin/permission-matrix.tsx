"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import * as DM from "@radix-ui/react-dropdown-menu";
import { Ban, Check, Eye, Pencil, RotateCcw, ShieldCheck } from "lucide-react";
import type { AccessLevel, Module, Role } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { LEVELS, MODULE_LABEL, MODULES, ROLE_LABEL, ROLES } from "@/server/rbac/modules";
import { resetPermissions, setPermission } from "./actions";

const LEVEL_UI: Record<AccessLevel, { label: string; icon: typeof Eye; cls: string; desc: string }> = {
  NONE: { label: "None", icon: Ban, cls: "bg-neutral-soft text-fg-subtle", desc: "Hidden from the sidebar; URLs return not found." },
  VIEW: { label: "View", icon: Eye, cls: "bg-info-soft text-info", desc: "Read-only." },
  EDIT: { label: "Edit", icon: Pencil, cls: "bg-brand-soft text-brand-soft-fg", desc: "Create, edit, delete; submit for review." },
  APPROVE: { label: "Approve", icon: ShieldCheck, cls: "bg-success-soft text-success", desc: "Edit plus approve, sign off and lock." },
};

type Matrix = Record<Role, Record<Module, AccessLevel>>;

export function PermissionMatrix({
  projects, scopeId, matrix, orgMatrix, overrides,
}: { projects: { id: string; name: string }[]; scopeId: string | null; matrix: Matrix; orgMatrix: Matrix; overrides: string[] }) {
  const router = useRouter();
  const [m, setM] = React.useState(matrix);
  const [ov, setOv] = React.useState(new Set(overrides));
  const [, start] = React.useTransition();
  React.useEffect(() => { setM(matrix); setOv(new Set(overrides)); }, [matrix, overrides]);

  const change = (role: Role, mod: Module, level: AccessLevel) => {
    const prev = m[role][mod];
    if (prev === level) return;
    setM((x) => ({ ...x, [role]: { ...x[role], [mod]: level } }));
    if (scopeId) setOv((s) => new Set(s).add(`${role}:${mod}`));
    start(async () => {
      const r = await setPermission(scopeId, role, mod, level);
      if (r.ok) toast.success(`${ROLE_LABEL[role]} · ${MODULE_LABEL[mod]} → ${LEVEL_UI[level].label}`);
      else {
        setM((x) => ({ ...x, [role]: { ...x[role], [mod]: prev } }));
        toast.error(r.error);
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-72">
          <Select
            aria-label="Scope"
            value={scopeId ?? "org"}
            onValueChange={(v) => router.push(v === "org" ? "/admin/permissions" : `/admin/permissions?project=${v}`)}
            options={[{ value: "org", label: "Organisation default (all projects)" }, ...projects.map((p) => ({ value: p.id, label: `Project · ${p.name}` }))]}
          />
        </div>
        <p className="text-[13px] text-fg-muted">
          {scopeId ? "Changes here override the organisation default for this project only. Overridden cells have a dot." : "Defaults apply to every project unless a project overrides them."}
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="ml-auto"
          onClick={() =>
            start(async () => {
              const r = await resetPermissions(scopeId);
              r.ok ? toast.success(scopeId ? "Overrides cleared" : "Reset to defaults") : toast.error(r.error);
              router.refresh();
            })
          }
        >
          <RotateCcw /> {scopeId ? "Clear overrides" : "Reset to defaults"}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-sm">
        <table className="w-full min-w-[900px] border-separate border-spacing-0 text-[13px]">
          <caption className="sr-only">Permission matrix: roles by module</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 border-b border-border bg-bg-subtle px-4 py-2.5 text-left text-[12px] font-medium text-fg-muted">Role</th>
              {MODULES.map((mod) => (
                <th key={mod} scope="col" className="border-b border-border bg-bg-subtle px-2 py-2.5 text-left text-[12px] font-medium text-fg-muted">
                  {MODULE_LABEL[mod]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROLES.map((role) => (
              <tr key={role}>
                <th scope="row" className="sticky left-0 z-10 border-b border-border bg-surface px-4 py-2 text-left font-medium">
                  {ROLE_LABEL[role]}
                </th>
                {MODULES.map((mod) => {
                  const lvl = m[role][mod];
                  const ui = LEVEL_UI[lvl];
                  const isOv = ov.has(`${role}:${mod}`);
                  return (
                    <td key={mod} className="border-b border-border px-1.5 py-1.5">
                      <DM.Root>
                        <DM.Trigger
                          className={cn("relative inline-flex h-7 w-full min-w-[92px] items-center gap-1.5 rounded-md px-2 text-[12px] font-medium transition hover:ring-1 hover:ring-border-strong", ui.cls)}
                          aria-label={`${ROLE_LABEL[role]}, ${MODULE_LABEL[mod]}: ${ui.label}. Change`}
                        >
                          <ui.icon className="size-3.5" aria-hidden /> {ui.label}
                          {isOv && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-warning" title={`Overrides org default (${LEVEL_UI[orgMatrix[role][mod]].label})`} />}
                        </DM.Trigger>
                        <DM.Portal>
                          <DM.Content sideOffset={4} className="z-50 w-64 rounded-lg border border-border bg-surface-raised p-1 shadow-lg">
                            {LEVELS.map((l) => {
                              const L = LEVEL_UI[l];
                              return (
                                <DM.Item key={l} onSelect={() => change(role, mod, l)} className="flex cursor-pointer gap-2 rounded-md px-2 py-1.5 outline-none data-[highlighted]:bg-surface-hover">
                                  <L.icon className="mt-0.5 size-4 text-fg-muted" />
                                  <span className="flex-1">
                                    <span className="block text-[13px] font-medium">{L.label}</span>
                                    <span className="block text-[11px] text-fg-muted">{L.desc}</span>
                                  </span>
                                  {l === lvl && <Check className="mt-0.5 size-4 text-brand" />}
                                </DM.Item>
                              );
                            })}
                          </DM.Content>
                        </DM.Portal>
                      </DM.Root>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-4 text-[12px] text-fg-muted">
        {LEVELS.map((l) => {
          const L = LEVEL_UI[l];
          return (
            <span key={l} className="inline-flex items-center gap-1.5">
              <span className={cn("inline-flex size-5 items-center justify-center rounded", L.cls)}><L.icon className="size-3" /></span>
              <b className="font-medium text-fg">{L.label}</b> {L.desc}
            </span>
          );
        })}
      </div>
      <p className="text-[12px] text-fg-subtle">Overview is visible to every member. Project Settings and Admin are limited to workspace admins, who bypass this matrix.</p>
    </div>
  );
}
