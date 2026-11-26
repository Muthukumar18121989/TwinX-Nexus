"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { PROJECT_NAV } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import { ProjectMark } from "./logo";

export function Sidebar({
  projectKey, projectName, color, slugs, roleLabel,
}: { projectKey: string; projectName: string; color: string | null; slugs: string[]; roleLabel: string }) {
  const path = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const items = PROJECT_NAV.filter((n) => slugs.includes(n.slug));

  React.useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("tx-sidebar") === "1");
    } catch {}
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("tx-sidebar", c ? "0" : "1");
      } catch {}
      return !c;
    });
  };

  // "G then letter" keyboard navigation, like Linear.
  React.useEffect(() => {
    let pending = false;
    let t: ReturnType<typeof setTimeout>;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || e.metaKey || e.ctrlKey) return;
      if (e.key.toLowerCase() === "g") {
        pending = true;
        clearTimeout(t);
        t = setTimeout(() => (pending = false), 900);
        return;
      }
      if (pending) {
        const hit = items.find((n) => n.shortcut?.split(" ")[1]?.toLowerCase() === e.key.toLowerCase());
        if (hit) router.push(`/p/${projectKey}/${hit.slug}`);
        pending = false;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, projectKey, router]);

  return (
    <nav
      aria-label="Project"
      className={cn("hidden shrink-0 flex-col border-r border-border bg-bg-subtle transition-[width] duration-200 md:flex", collapsed ? "w-[56px]" : "w-60")}
    >
      <div className={cn("flex items-center gap-2 px-3 pb-2 pt-4", collapsed && "justify-center px-0")}>
        <ProjectMark name={projectName} color={color} size={collapsed ? 26 : 28} />
        {!collapsed && (
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold">{projectName}</div>
            <div className="truncate text-[11px] text-fg-subtle">{roleLabel}</div>
          </div>
        )}
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
        {items.map((n) => {
          const href = `/p/${projectKey}/${n.slug}`;
          const active = path === href || path.startsWith(href + "/");
          const link = (
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
                active ? "bg-surface text-fg shadow-sm ring-1 ring-border" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
                collapsed && "justify-center px-0",
              )}
            >
              <n.icon className={cn("size-4 shrink-0", active ? "text-brand" : "text-fg-subtle group-hover:text-fg-muted")} />
              {!collapsed && <span className="truncate">{n.label}</span>}
            </Link>
          );
          return <li key={n.slug}>{collapsed ? <Tooltip content={n.label} side="right">{link}</Tooltip> : link}</li>;
        })}
      </ul>
      <div className="border-t border-border p-2">
        <button
          onClick={toggle}
          className={cn("flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[12px] text-fg-subtle hover:bg-surface-hover hover:text-fg", collapsed && "justify-center px-0")}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-4" /> Collapse</>}
        </button>
      </div>
    </nav>
  );
}

/** Horizontal module nav for tablet / small screens. */
export function MobileModuleNav({ projectKey, slugs }: { projectKey: string; slugs: string[] }) {
  const path = usePathname();
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-border bg-bg-subtle px-3 py-2 md:hidden">
      {PROJECT_NAV.filter((n) => slugs.includes(n.slug)).map((n) => {
        const href = `/p/${projectKey}/${n.slug}`;
        const active = path.startsWith(href);
        return (
          <Link key={n.slug} href={href} className={cn("flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-medium", active ? "bg-surface text-fg shadow-sm" : "text-fg-muted")}>
            <n.icon className="size-3.5" /> {n.label}
          </Link>
        );
      })}
    </div>
  );
}
