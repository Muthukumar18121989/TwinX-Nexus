import Link from "next/link";
import { AlertTriangle, Ban, Bug, CalendarClock, Clock, FileText, Monitor, PenTool, Rocket, Server, KanbanSquare, type LucideIcon } from "lucide-react";
import type { Role } from "@prisma/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { StatusChip, Pill } from "@/components/patterns/status-chip";
import { ProgressBar } from "@/components/patterns/progress";
import { ProjectMark } from "@/components/shell/logo";
import { STATUS } from "@/lib/status";
import { cn, formatDate, timeAgo } from "@/lib/utils";
import { ROLE_LABEL, ROLE_SHORT } from "@/server/rbac/modules";
import { ApprovalActions } from "./approval-actions";
import { PHASES, type ApprovalItem, type Dashboard, type DashProject, type ItemKind, type Person, type SprintHealth, type WorkItem, type Workload } from "./queries";

const KIND: Record<ItemKind, { label: string; icon: LucideIcon }> = {
  task: { label: "Task", icon: KanbanSquare },
  design: { label: "Design", icon: PenTool },
  build: { label: "Build", icon: Monitor },
  requirement: { label: "Requirement", icon: FileText },
  api: { label: "API", icon: Server },
  defect: { label: "Bug", icon: Bug },
  release: { label: "Release", icon: Rocket },
};

/** Sort: blocked, overdue, then actionable, then the rest. */
export function rank(items: WorkItem[]) {
  const score = (i: WorkItem) => (i.blocked ? 0 : i.overdue ? 1 : i.actionable ? 2 : 3);
  return [...items].sort((a, b) => score(a) - score(b) || (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity));
}

// ───────────── Flags ─────────────

export type Flag = { key: string; label: string; value: number; hint: string; icon: React.ReactNode; tone: "brand" | "danger" | "warning" | "info" | "neutral"; href?: string };

const FLAG_TONE: Record<Flag["tone"], string> = {
  brand: "text-brand",
  danger: "text-danger",
  warning: "text-warning",
  info: "text-info",
  neutral: "text-fg-muted",
};

export function FlagRow({ flags }: { flags: Flag[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="action-flags">
      {flags.map((f) => {
        const body = (
          <div className={cn("h-full rounded-lg border border-border bg-surface p-4 shadow-sm transition-colors", f.href && "hover:border-border-strong")}>
            <div className="flex items-center justify-between text-[12px] font-medium text-fg-muted">
              {f.label}
              <span className={cn("[&_svg]:size-4", f.value ? FLAG_TONE[f.tone] : "text-fg-subtle")}>{f.icon}</span>
            </div>
            <div className={cn("mt-2 text-2xl font-semibold tracking-tight tabular-nums", f.value && f.tone === "danger" && "text-danger")}>{f.value}</div>
            <div className="mt-1 text-[12px] text-fg-muted">{f.hint}</div>
          </div>
        );
        return f.href ? <a key={f.key} href={f.href} data-flag={f.key}>{body}</a> : <div key={f.key} data-flag={f.key}>{body}</div>;
      })}
    </div>
  );
}

// ───────────── Stage stepper ─────────────

export function PhaseStepper({ phase, compact }: { phase: string; compact?: boolean }) {
  const at = PHASES.indexOf(phase as (typeof PHASES)[number]);
  return (
    <div className="min-w-0" aria-label={`Stage: ${STATUS[phase]?.label ?? phase} (${at + 1} of ${PHASES.length})`} role="img">
      <div className="flex items-center gap-1">
        {PHASES.map((p, i) => (
          <span
            key={p}
            title={STATUS[p]?.label}
            className={cn("h-1.5 flex-1 rounded-full", i < at ? "bg-brand/60" : i === at ? "bg-brand" : "bg-neutral-soft")}
          />
        ))}
      </div>
      {!compact && (
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-fg-subtle">
          <span className="font-medium text-fg">{STATUS[phase]?.label ?? phase}</span>
          <span>Stage {at + 1} of {PHASES.length}</span>
        </div>
      )}
    </div>
  );
}

// ───────────── Item lists ─────────────

function ItemFlags({ item }: { item: WorkItem }) {
  return (
    <>
      {item.blocked && <Pill tone="danger"><Ban className="mr-1 size-3" />Blocked</Pill>}
      {item.overdue && <Pill tone="warning"><Clock className="mr-1 size-3" />Overdue</Pill>}
      {item.severity && (item.severity === "CRITICAL" || item.severity === "HIGH") && <Pill tone="danger">{item.severity === "CRITICAL" ? "Critical" : "High"}</Pill>}
    </>
  );
}

export function ItemRow({ item, owner, right }: { item: WorkItem; owner?: Person | null; right?: React.ReactNode }) {
  const K = KIND[item.kind];
  return (
    <li className="flex items-center gap-3 py-2.5" data-item={item.code}>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-bg-subtle text-fg-muted"><K.icon className="size-3.5" aria-label={K.label} /></span>
      <div className="min-w-0 flex-1">
        <Link href={item.href} className="block truncate text-[13px] font-medium hover:underline">{item.title}</Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg-muted">
          <span className="font-mono text-[11px]">{item.code}</span>
          <span>·</span>
          <span>{item.projectName}</span>
          {item.due && <><span>·</span><span className={cn(item.overdue && "text-warning")}>due {formatDate(item.due)}</span></>}
          {item.blockedReason && <><span>·</span><span className="truncate text-danger">{item.blockedReason}</span></>}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        <ItemFlags item={item} />
        {item.percent !== undefined && item.percent > 0 && <span className="w-16"><ProgressBar value={item.percent} label={`${item.title} build progress`} /></span>}
        <StatusChip status={item.status} />
        {owner && <Avatar name={owner.name} email={owner.email} image={owner.image} size={22} />}
        {right}
      </div>
    </li>
  );
}

export function ItemListCard({
  title, subtitle, items, people, empty, max = 8, testId,
}: { title: string; subtitle?: string; items: WorkItem[]; people?: Map<string, Person>; empty: string; max?: number; testId?: string }) {
  const shown = items.slice(0, max);
  return (
    <Card data-testid={testId}>
      <CardHeader>
        <div>
          <CardTitle>{title} <span className="ml-1 font-normal text-fg-subtle tabular-nums">{items.length}</span></CardTitle>
          {subtitle && <p className="mt-0.5 text-[13px] text-fg-muted">{subtitle}</p>}
        </div>
      </CardHeader>
      <CardContent>
        {shown.length ? (
          <ul className="divide-y divide-border">
            {shown.map((i) => <ItemRow key={i.kind + i.id} item={i} owner={people && i.ownerId ? people.get(i.ownerId) : undefined} />)}
          </ul>
        ) : (
          <p className="rounded-md bg-bg-subtle px-4 py-6 text-center text-[13px] text-fg-muted">{empty}</p>
        )}
        {items.length > max && <p className="mt-2 text-[12px] text-fg-subtle">+{items.length - max} more</p>}
      </CardContent>
    </Card>
  );
}

export function ApprovalsCard({ approvals, people }: { approvals: ApprovalItem[]; people: Map<string, Person> }) {
  return (
    <Card data-testid="approvals">
      <CardHeader>
        <div>
          <CardTitle>Pending approvals <span className="ml-1 font-normal text-fg-subtle tabular-nums">{approvals.length}</span></CardTitle>
          <p className="mt-0.5 text-[13px] text-fg-muted">Requirements and designs in review, and releases that need your sign-off.</p>
        </div>
      </CardHeader>
      <CardContent>
        {approvals.length ? (
          <ul className="divide-y divide-border">
            {approvals.slice(0, 10).map((a) => (
              <ItemRow
                key={a.kind + a.id}
                item={a}
                owner={a.ownerId ? people.get(a.ownerId) : undefined}
                right={
                  (a.kind === "requirement" || a.kind === "design" || a.kind === "release") && (
                    <ApprovalActions projectKey={a.projectKey} kind={a.kind} id={a.id.split(":")[0]} label={a.code} />
                  )
                }
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-md bg-bg-subtle px-4 py-6 text-center text-[13px] text-fg-muted">Nothing is waiting for your approval.</p>
        )}
      </CardContent>
    </Card>
  );
}

// ───────────── Projects ─────────────

function TeamByRole({ team }: { team: DashProject["team"] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1.5">
      {team.map((t) => (
        <span key={t.role} className="flex items-center gap-1.5" title={`${ROLE_LABEL[t.role]}: ${t.people.map((p) => p.name ?? p.email).join(", ")}`}>
          <span className="text-[11px] font-medium text-fg-subtle">{ROLE_SHORT[t.role]}</span>
          <AvatarStack people={t.people} size={20} max={3} />
        </span>
      ))}
    </div>
  );
}

function CountChips({ c }: { c: DashProject["counts"] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {c.approvals > 0 && <Pill tone="brand">{c.approvals} to approve</Pill>}
      {c.blocked > 0 && <Pill tone="danger">{c.blocked} blocked</Pill>}
      {c.overdue > 0 && <Pill tone="warning">{c.overdue} overdue</Pill>}
      {c.openBugs > 0 && <Pill>{c.openBugs} bugs</Pill>}
      {!c.approvals && !c.blocked && !c.overdue && !c.openBugs && <span className="text-[12px] text-fg-subtle">All clear</span>}
    </div>
  );
}

export function PortfolioCard({ projects }: { projects: DashProject[] }) {
  return (
    <Card data-testid="portfolio">
      <CardHeader>
        <div>
          <CardTitle>All projects</CardTitle>
          <p className="mt-0.5 text-[13px] text-fg-muted">Development stage, progress, who is involved and what needs attention.</p>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead className="text-[12px] text-fg-muted">
            <tr className="border-b border-border">
              <th className="py-2 pr-4 font-medium">Project</th>
              <th className="w-[210px] py-2 pr-4 font-medium">Stage</th>
              <th className="w-[140px] py-2 pr-4 font-medium">Progress</th>
              <th className="py-2 pr-4 font-medium">Team</th>
              <th className="py-2 pr-4 font-medium">Sprint</th>
              <th className="py-2 font-medium">Flags</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {projects.map((p) => (
              <tr key={p.id} data-project={p.key} className="align-middle">
                <td className="py-3 pr-4">
                  <Link href={`/p/${p.key}/overview`} className="flex items-center gap-2.5 font-medium hover:underline">
                    <ProjectMark name={p.name} color={p.color} /> {p.name}
                  </Link>
                </td>
                <td className="py-3 pr-4"><PhaseStepper phase={p.phase} /></td>
                <td className="py-3 pr-4"><ProgressBar value={p.progress} label={`${p.name} progress`} /></td>
                <td className="py-3 pr-4"><TeamByRole team={p.team} /></td>
                <td className="py-3 pr-4 text-fg-muted">
                  {p.sprint ? <span>{p.sprint.name} · {p.sprint.daysLeft}d left</span> : <span className="text-fg-subtle">None active</span>}
                </td>
                <td className="py-3"><CountChips c={p.counts} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

export function MyProjectsCard({ projects }: { projects: DashProject[] }) {
  return (
    <Card data-testid="my-projects">
      <CardHeader>
        <CardTitle>My projects <span className="ml-1 font-normal text-fg-subtle tabular-nums">{projects.length}</span></CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {projects.map((p) => (
          <Link key={p.id} href={`/p/${p.key}/overview`} data-project={p.key} className="block rounded-md border border-border p-3 transition-colors hover:border-border-strong hover:bg-surface-hover">
            <div className="flex items-center gap-2.5">
              <ProjectMark name={p.name} color={p.color} />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{p.name}</span>
              {p.myRole && <Pill tone="brand">{ROLE_LABEL[p.myRole]}</Pill>}
            </div>
            <div className="mt-3"><PhaseStepper phase={p.phase} /></div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <AvatarStack people={p.team.flatMap((t) => t.people)} size={20} max={5} />
              <CountChips c={p.counts} />
            </div>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}

// ───────────── Breakdown ─────────────

export function BreakdownCard({ title, subtitle, items, statuses, testId }: { title: string; subtitle?: string; items: WorkItem[]; statuses: string[]; testId?: string }) {
  const total = items.length || 1;
  return (
    <Card data-testid={testId}>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          {subtitle && <p className="mt-0.5 text-[13px] text-fg-muted">{subtitle}</p>}
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {statuses.map((s) => {
          const n = items.filter((i) => i.status === s).length;
          return (
            <div key={s} className="flex items-center gap-3">
              <span className="w-[150px] shrink-0"><StatusChip status={s} /></span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-soft"><div className="h-full rounded-full bg-brand" style={{ width: `${(n / total) * 100}%` }} /></div>
              <span className="w-6 text-right text-[13px] tabular-nums">{n}</span>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

// ───────────── Delivery ─────────────

export function SprintHealthCard({ sprints }: { sprints: SprintHealth[] }) {
  return (
    <Card data-testid="sprint-health">
      <CardHeader>
        <div>
          <CardTitle>Sprint health</CardTitle>
          <p className="mt-0.5 text-[13px] text-fg-muted">Points done against time elapsed in each active sprint.</p>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {sprints.length === 0 && <p className="rounded-md bg-bg-subtle px-4 py-6 text-center text-[13px] text-fg-muted">No active sprints.</p>}
        {sprints.map((s) => {
          const pct = s.points ? Math.round((s.donePoints / s.points) * 100) : 0;
          const behind = pct + 15 < s.expectedPct;
          return (
            <div key={s.projectKey + s.name}>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span className="font-medium">{s.projectName} · {s.name}</span>
                <span className="flex items-center gap-1.5 text-[12px] text-fg-muted">
                  {behind ? <Pill tone="warning">Behind</Pill> : <Pill tone="success">On track</Pill>}
                  {s.blockedTasks > 0 && <Pill tone="danger">{s.blockedTasks} blocked</Pill>}
                  <CalendarClock className="size-3.5" /> {s.daysLeft}d left · ends {formatDate(s.endDate)}
                </span>
              </div>
              <ProgressBar value={pct} label={`${s.name} points done`} />
              <div className="mt-1 text-[12px] text-fg-subtle">{s.donePoints}/{s.points} points · {s.doneTasks}/{s.tasks} tasks done · {s.expectedPct}% of time used</div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export function WorkloadCard({ rows, title = "Team workload" }: { rows: Workload[]; title?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.open));
  return (
    <Card data-testid="workload">
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          <p className="mt-0.5 text-[13px] text-fg-muted">Open items assigned to each person.</p>
        </div>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.person.id} className="flex items-center gap-3 text-[13px]">
              <Avatar {...r.person} size={24} />
              <div className="w-[170px] min-w-0 shrink-0">
                <div className="truncate font-medium">{r.person.name ?? r.person.email}</div>
                <div className="truncate text-[11px] text-fg-subtle">{r.roles.map((x) => ROLE_SHORT[x as Role] ?? x).join(", ")}</div>
              </div>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-soft"><div className="h-full rounded-full bg-brand" style={{ width: `${(r.open / max) * 100}%` }} /></div>
              <span className="w-6 text-right tabular-nums">{r.open}</span>
              <span className="flex w-[110px] justify-end gap-1">
                {r.blocked > 0 && <Pill tone="danger">{r.blocked} blocked</Pill>}
                {r.overdue > 0 && <Pill tone="warning">{r.overdue} late</Pill>}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function ReleasesCard({ releases }: { releases: Dashboard["releases"] }) {
  return (
    <Card data-testid="releases">
      <CardHeader>
        <div>
          <CardTitle>Upcoming releases</CardTitle>
          <p className="mt-0.5 text-[13px] text-fg-muted">Where each release has reached, and who still needs to sign off.</p>
        </div>
      </CardHeader>
      <CardContent>
        {releases.length === 0 && <p className="rounded-md bg-bg-subtle px-4 py-6 text-center text-[13px] text-fg-muted">No releases planned.</p>}
        <ul className="divide-y divide-border">
          {releases.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-[13px]">
              <span className="font-mono font-medium">{r.version}</span>
              <span className="text-fg-muted">{r.projectName}</span>
              <span className="text-[12px] text-fg-subtle">{r.plannedAt ? `planned ${formatDate(r.plannedAt)}` : "unscheduled"}</span>
              <span className="ml-auto flex flex-wrap gap-1">
                {(["DEV", "QA", "UAT", "PROD"] as const).map((e) => <Pill key={e} tone={r.envs.includes(e) ? "success" : "neutral"}>{e}</Pill>)}
                {r.needs.map((k) => <Pill key={k} tone={r.signOffs.includes(k) ? "success" : "warning"}>{ROLE_SHORT[k as Role] ?? k} {r.signOffs.includes(k) ? "✓" : "pending"}</Pill>)}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function ActivityCard({ activity }: { activity: Dashboard["activity"] }) {
  return (
    <Card>
      <CardHeader><CardTitle>Recent activity</CardTitle></CardHeader>
      <CardContent>
        {activity.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-fg-muted">No activity yet.</p>
        ) : (
          <ol className="space-y-3.5">
            {activity.map((a) => (
              <li key={a.id} className="flex gap-3">
                <Avatar name={a.actor?.name} email={a.actor?.email} image={a.actor?.image} size={24} />
                <div className="min-w-0 text-[13px]">
                  <span className="font-medium">{a.actor?.name ?? "Someone"}</span> <span className="text-fg-muted">{a.summary ?? a.action.toLowerCase()}</span>
                  <div className="text-[12px] text-fg-subtle">{a.projectKey && <span className="font-mono">{a.projectKey} · </span>}{timeAgo(a.createdAt)}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

export const FLAG_ICONS = { waiting: <AlertTriangle />, blocked: <Ban />, overdue: <Clock /> };
