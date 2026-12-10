"use client";
import * as React from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import type { SwitcherProject } from "@/server/projects";
import { ProjectSwitcher } from "./project-switcher";
import { CommandPalette } from "./command-palette";
import { NotificationsBell } from "./notifications";
import { UserMenu } from "./user-menu";
import { AiPanel } from "./ai-panel";
import { Logo } from "./logo";

export type ShellUser = { id: string; name: string | null; email: string; image: string | null; isAdmin: boolean };

export function Topbar({ user, projects }: { user: ShellUser; projects: SwitcherProject[] }) {
  const pathname = usePathname();
  const params = useParams<{ projectKey?: string }>();
  const current = projects.find((p) => p.key === params.projectKey?.toUpperCase()) ?? null;
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [aiOpen, setAiOpen] = React.useState(false);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setAiOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-surface/80 px-3 backdrop-blur supports-[backdrop-filter]:bg-surface/70">
      <Link href="/dashboard" className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-surface-hover" aria-label="TwinX Nexus home">
        <Logo />
        <span className="hidden text-[13px] font-semibold tracking-tight sm:inline">TwinX Nexus</span>
      </Link>
      <span className="text-fg-subtle/60" aria-hidden>/</span>
      <ProjectSwitcher projects={projects} current={current} isAdmin={user.isAdmin} />
      <nav aria-label="Main" className="ml-1 hidden items-center gap-0.5 lg:flex">
        {[{ href: "/dashboard", label: "Dashboard" }, { href: "/projects", label: "Projects" }].map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={pathname === l.href ? "page" : undefined}
            className="rounded-md px-2 py-1 text-[13px] text-fg-muted hover:bg-surface-hover hover:text-fg aria-[current=page]:bg-surface-hover aria-[current=page]:font-medium aria-[current=page]:text-fg"
          >
            {l.label}
          </Link>
        ))}
      </nav>

      <button
        onClick={() => setPaletteOpen(true)}
        className="mx-auto hidden h-8 w-full max-w-md items-center gap-2 rounded-md border border-border bg-bg-subtle px-2.5 text-[13px] text-fg-subtle transition-colors hover:border-border-strong hover:text-fg-muted md:flex"
        aria-label="Search and commands"
      >
        <Search className="size-4" />
        {current ? `Search ${current.name}…` : "Search or jump to…"}
        <kbd className="ml-auto rounded border border-border bg-surface px-1.5 font-mono text-[11px]">⌘K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-1 md:ml-0">
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Search" onClick={() => setPaletteOpen(true)}>
          <Search />
        </Button>
        <NotificationsBell />
        <Tooltip content={<span>AI Assistant <kbd className="ml-1 font-mono">⌘J</kbd></span>}>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Toggle AI Assistant"
            aria-pressed={aiOpen}
            onClick={() => setAiOpen((o) => !o)}
            className={aiOpen ? "bg-brand-soft text-brand-soft-fg" : undefined}
          >
            <Sparkles />
          </Button>
        </Tooltip>
        <UserMenu user={user} />
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} projects={projects} current={current} isAdmin={user.isAdmin} />
      <AiPanel open={aiOpen} onClose={() => setAiOpen(false)} project={current} />
    </header>
  );
}
