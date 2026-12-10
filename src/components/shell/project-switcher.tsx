"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, LayoutDashboard, LayoutGrid, Plus, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { SwitcherProject } from "@/server/projects";
import { ProjectMark } from "./logo";

export function ProjectSwitcher({ projects, current, isAdmin }: { projects: SwitcherProject[]; current: SwitcherProject | null; isAdmin: boolean }) {
  const [open, setOpen] = React.useState(false);
  const router = useRouter();
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="flex h-8 max-w-56 items-center gap-2 rounded-md px-2 text-[13px] font-medium hover:bg-surface-hover"
          aria-label="Switch project"
        >
          {current ? <ProjectMark name={current.name} color={current.color} /> : <LayoutGrid className="size-4 text-fg-muted" />}
          <span className="truncate">{current?.name ?? "All projects"}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-fg-subtle" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0">
        <Command loop>
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 text-fg-subtle" />
            <Command.Input placeholder="Find a project…" className="h-10 flex-1 bg-transparent text-[13px] outline-none placeholder:text-fg-subtle" />
          </div>
          <Command.List className="max-h-72 overflow-y-auto p-1">
            <Command.Empty className="px-3 py-6 text-center text-[13px] text-fg-muted">No projects found.</Command.Empty>
            <Command.Group>
              {projects.filter((p) => !p.archived).map((p) => (
                <Command.Item
                  key={p.id}
                  value={`${p.name} ${p.key}`}
                  onSelect={() => go(`/p/${p.key}/overview`)}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] data-[selected=true]:bg-surface-hover"
                >
                  <ProjectMark name={p.name} color={p.color} />
                  <span className="flex-1 truncate">{p.name}</span>
                  <span className="font-mono text-[11px] text-fg-subtle">{p.key}</span>
                  {current?.id === p.id && <Check className="size-3.5 text-brand" />}
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
          <div className="border-t border-border p-1">
            <button onClick={() => go("/dashboard")} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-fg-muted hover:bg-surface-hover hover:text-fg">
              <LayoutDashboard className="size-4" /> My dashboard
            </button>
            <button onClick={() => go("/projects")} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-fg-muted hover:bg-surface-hover hover:text-fg">
              <LayoutGrid className="size-4" /> All projects
            </button>
            {isAdmin && (
              <button onClick={() => go("/admin/projects?new=1")} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-fg-muted hover:bg-surface-hover hover:text-fg">
                <Plus className="size-4" /> New project
              </button>
            )}
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
