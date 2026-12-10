"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowRight, LayoutDashboard, LayoutGrid, Moon, Search, Shield, Sun, Users, KeyRound, ScrollText, FileSearch } from "lucide-react";
import type { SwitcherProject } from "@/server/projects";
import { PROJECT_NAV } from "@/lib/nav";
import { ProjectMark } from "./logo";

type SearchHit = { id: string; type: string; title: string; subtitle?: string; href: string };

const itemCls =
  "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] data-[selected=true]:bg-surface-hover [&_svg]:size-4 [&_svg]:text-fg-muted";
const groupCls =
  "[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-fg-subtle";

export function CommandPalette({
  open, onOpenChange, projects, current, isAdmin,
}: { open: boolean; onOpenChange: (o: boolean) => void; projects: SwitcherProject[]; current: SwitcherProject | null; isAdmin: boolean }) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);

  React.useEffect(() => {
    if (!open) setQ("");
  }, [open]);

  // Entity search inside the current project (debounced).
  React.useEffect(() => {
    if (!current || q.trim().length < 2) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/p/${current.key}/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { hits: [] }))
        .then((d) => setHits(d.hits ?? []))
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, current]);

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  const nav = current ? PROJECT_NAV.filter((n) => current.nav.includes(n.slug)) : [];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]" />
        <DialogPrimitive.Content className="fixed left-1/2 top-[14vh] z-50 w-[calc(100%-32px)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface-raised shadow-lg focus:outline-none">
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Search projects, pages and records, or run a command.</DialogPrimitive.Description>
          <Command loop shouldFilter={true}>
            <div className="flex items-center gap-2 border-b border-border px-4">
              <Search className="size-4 text-fg-subtle" />
              <Command.Input
                value={q}
                onValueChange={setQ}
                placeholder={current ? `Search ${current.name} or type a command…` : "Search projects or type a command…"}
                className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-subtle"
              />
              <kbd className="rounded border border-border px-1.5 font-mono text-[11px] text-fg-subtle">Esc</kbd>
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-1.5">
              <Command.Empty className="px-3 py-8 text-center text-[13px] text-fg-muted">Nothing matches “{q}”.</Command.Empty>

              {hits.length > 0 && (
                <Command.Group heading="Records" className={groupCls}>
                  {hits.map((h) => (
                    <Command.Item key={h.id} value={`${h.title} ${h.subtitle ?? ""} ${q}`} onSelect={() => run(() => router.push(h.href))} className={itemCls}>
                      <FileSearch />
                      <span className="flex-1 truncate">{h.title}</span>
                      <span className="text-[11px] text-fg-subtle">{h.type}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {current && (
                <Command.Group heading={current.name} className={groupCls}>
                  {nav.map((n) => (
                    <Command.Item key={n.slug} value={`Go to ${n.label}`} onSelect={() => run(() => router.push(`/p/${current.key}/${n.slug}`))} className={itemCls}>
                      <n.icon />
                      <span className="flex-1">Go to {n.label}</span>
                      {n.shortcut && <span className="font-mono text-[11px] text-fg-subtle">{n.shortcut}</span>}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              <Command.Group heading="Projects" className={groupCls}>
                {projects.filter((p) => !p.archived).map((p) => (
                  <Command.Item key={p.id} value={`Project ${p.name} ${p.key}`} onSelect={() => run(() => router.push(`/p/${p.key}/overview`))} className={itemCls}>
                    <ProjectMark name={p.name} color={p.color} size={18} />
                    <span className="flex-1 truncate">{p.name}</span>
                    <ArrowRight className="opacity-0 [[data-selected=true]_&]:opacity-100" />
                  </Command.Item>
                ))}
                <Command.Item value="My dashboard home action flags approvals" onSelect={() => run(() => router.push("/dashboard"))} className={itemCls}>
                  <LayoutDashboard /> My dashboard
                </Command.Item>
                <Command.Item value="All projects dashboard" onSelect={() => run(() => router.push("/projects"))} className={itemCls}>
                  <LayoutGrid /> All projects
                </Command.Item>
              </Command.Group>

              {isAdmin && (
                <Command.Group heading="Admin" className={groupCls}>
                  <Command.Item value="Admin users invite" onSelect={() => run(() => router.push("/admin/users"))} className={itemCls}><Users /> Users and invites</Command.Item>
                  <Command.Item value="Admin projects members roles" onSelect={() => run(() => router.push("/admin/projects"))} className={itemCls}><LayoutGrid /> Projects and members</Command.Item>
                  <Command.Item value="Admin permission matrix" onSelect={() => run(() => router.push("/admin/permissions"))} className={itemCls}><Shield /> Permission matrix</Command.Item>
                  <Command.Item value="Admin audit log" onSelect={() => run(() => router.push("/admin/audit"))} className={itemCls}><ScrollText /> Audit log</Command.Item>
                  <Command.Item value="Admin integrations github tokens ai" onSelect={() => run(() => router.push("/admin/integrations"))} className={itemCls}><KeyRound /> Integrations and AI</Command.Item>
                </Command.Group>
              )}

              <Command.Group heading="Preferences" className={groupCls}>
                <Command.Item value="Toggle theme dark light mode" onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))} className={itemCls}>
                  {resolvedTheme === "dark" ? <Sun /> : <Moon />} Switch to {resolvedTheme === "dark" ? "light" : "dark"} mode
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
