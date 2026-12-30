// Shared presentational pieces for the dashboard. No server-only imports, so client panels can use them too.
import Link from "next/link";
import { Ban, Bug, FileText, FileJson2, KanbanSquare, Monitor, Network, PenTool, Rocket, Server, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { StatusChip } from "@/components/patterns/status-chip";
import { cn, formatDate } from "@/lib/utils";
import type { ItemKind, Person, WorkItem } from "./queries";

export const KIND: Record<ItemKind, { label: string; icon: LucideIcon }> = {
  task: { label: "Task", icon: KanbanSquare },
  design: { label: "Design", icon: PenTool },
  build: { label: "Build", icon: Monitor },
  requirement: { label: "Requirement", icon: FileText },
  api: { label: "API", icon: Server },
  defect: { label: "Bug", icon: Bug },
  release: { label: "Release", icon: Rocket },
  adr: { label: "Decision", icon: Network },
  contract: { label: "API contract", icon: FileJson2 },
};

/** A card with a consistent header. As a direct grid child it stretches to the row, so neighbours line up. */
export function Panel({
  title, count, subtitle, action, children, className, bodyClassName, testId, id,
}: {
  title: string; count?: number; subtitle?: string; action?: React.ReactNode; children: React.ReactNode;
  className?: string; bodyClassName?: string; testId?: string; id?: string;
}) {
  return (
    <section id={id} data-testid={testId} className={cn("flex min-w-0 flex-col rounded-xl border border-border bg-surface shadow-sm", className)}>
      <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold tracking-tight">
            {title}
            {count !== undefined && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-neutral-soft px-1.5 text-[11px] font-semibold tabular-nums text-fg-muted">{count}</span>
            )}
          </h2>
          {subtitle && <p className="mt-0.5 text-[12.5px] text-fg-muted">{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className={cn("min-h-0 flex-1 px-5 py-3", bodyClassName)}>{children}</div>
    </section>
  );
}

export function EmptyLine({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full min-h-[120px] items-center justify-center rounded-lg border border-dashed border-border text-[13px] text-fg-muted">{children}</div>;
}

/** Small circular progress used for build percentages and sprint completion. */
export function Ring({ value, size = 18, stroke = 2.5, tone = "brand", label }: { value: number; size?: number; stroke?: number; tone?: "brand" | "success" | "warning" | "danger"; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  const color = { brand: "var(--brand)", success: "var(--success)", warning: "var(--warning)", danger: "var(--danger)" }[tone];
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? `${Math.round(v)}%`} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--neutral-soft)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} />
    </svg>
  );
}

const SEV_DOT: Record<string, string> = { CRITICAL: "bg-danger", HIGH: "bg-warning", MEDIUM: "bg-info", LOW: "bg-fg-subtle" };

/**
 * One work item. Urgency is a slim accent bar on the left (red blocked, amber overdue) instead of
 * a row of pills; the right side always has the same shape: progress, status, owner, actions.
 */
export function ItemRow({ item, owner, actions, showProject = true }: { item: WorkItem; owner?: Person | null; actions?: React.ReactNode; showProject?: boolean }) {
  const K = KIND[item.kind];
  const accent = item.blocked ? "bg-danger" : item.overdue ? "bg-warning" : "bg-transparent";
  return (
    <li className="group relative -mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-surface-hover" data-item={item.code}>
      <span aria-hidden className={cn("absolute bottom-2.5 left-0 top-2.5 w-[3px] rounded-full", accent)} />
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-bg-subtle text-fg-muted" title={K.label}>
        <K.icon className="size-[15px]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={item.href} className="block truncate text-[13px] font-medium leading-5 text-fg hover:underline">
          {item.title}
        </Link>
        <div className="flex min-w-0 items-center gap-1.5 text-[12px] leading-5 text-fg-muted">
          {item.severity && <span aria-label={`${item.severity.toLowerCase()} severity`} title={`${item.severity.toLowerCase()} severity`} className={cn("size-1.5 shrink-0 rounded-full", SEV_DOT[item.severity])} />}
          <span className="shrink-0 font-mono text-[11px] text-fg-subtle">{item.code}</span>
          {showProject && (
            <>
              <span className="text-fg-subtle/60">·</span>
              <span className="flex min-w-0 items-center gap-1 truncate">
                <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: item.projectColor ?? "var(--brand)" }} />
                <span className="truncate">{item.projectName}</span>
              </span>
            </>
          )}
          {item.due && (
            <>
              <span className="text-fg-subtle/60">·</span>
              <span className={cn("shrink-0", item.overdue && "font-medium text-warning")}>{item.overdue ? "Overdue · " : "Due "}{formatDate(item.due)}</span>
            </>
          )}
        </div>
        {item.blocked && item.blockedReason && (
          <div className="mt-0.5 flex items-center gap-1 text-[12px] leading-5 text-danger">
            <Ban className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{item.blockedReason}</span>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {item.percent !== undefined && item.percent > 0 && (
          <span className="hidden items-center gap-1.5 text-[11.5px] tabular-nums text-fg-muted sm:flex">
            <Ring value={item.percent} label={`${item.percent}% built`} />
            {item.percent}%
          </span>
        )}
        <StatusChip status={item.status} />
        {owner !== undefined && (owner ? <Avatar name={owner.name} email={owner.email} image={owner.image} size={24} /> : <span className="size-6" />)}
        {actions}
      </div>
    </li>
  );
}
