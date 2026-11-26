import type { Module } from "@prisma/client";
import {
  LayoutDashboard, FileText, PenTool, Monitor, Server, Network, KanbanSquare, FlaskConical, Rocket, Sparkles, Settings,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { slug: string; label: string; icon: LucideIcon; module: Module | "OVERVIEW" | "SETTINGS"; shortcut?: string };

export const PROJECT_NAV: NavItem[] = [
  { slug: "overview", label: "Overview", icon: LayoutDashboard, module: "OVERVIEW", shortcut: "G O" },
  { slug: "requirements", label: "Requirements", icon: FileText, module: "REQUIREMENTS", shortcut: "G R" },
  { slug: "ux", label: "UX", icon: PenTool, module: "UX", shortcut: "G U" },
  { slug: "frontend", label: "Frontend", icon: Monitor, module: "FRONTEND", shortcut: "G F" },
  { slug: "backend", label: "Backend", icon: Server, module: "BACKEND", shortcut: "G B" },
  { slug: "architecture", label: "Architecture", icon: Network, module: "ARCHITECTURE", shortcut: "G A" },
  { slug: "sprints", label: "Sprints", icon: KanbanSquare, module: "SPRINTS", shortcut: "G S" },
  { slug: "testing", label: "Testing", icon: FlaskConical, module: "TESTING", shortcut: "G T" },
  { slug: "deployments", label: "Deployments", icon: Rocket, module: "DEPLOYMENTS", shortcut: "G D" },
  { slug: "ai", label: "AI Assistant", icon: Sparkles, module: "AI", shortcut: "G I" },
  { slug: "settings", label: "Settings", icon: Settings, module: "SETTINGS" },
];

/** Which nav items a user may see, given their access map (admin sees Settings). */
export function visibleNav(access: Record<string, string>, isAdmin: boolean) {
  return PROJECT_NAV.filter((n) => {
    if (n.module === "OVERVIEW") return true;
    if (n.module === "SETTINGS") return isAdmin;
    return access[n.module] && access[n.module] !== "NONE";
  });
}
