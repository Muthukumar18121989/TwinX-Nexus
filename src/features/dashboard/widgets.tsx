import Link from "next/link";
import { CalendarClock, Check, Clock } from "lucide-react";
import type { Role } from "@prisma/client";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Pill } from "@/components/patterns/status-chip";
import { ProgressBar } from "@/components/patterns/progress";
import { ProjectMark } from "@/components/shell/logo";
import { STATUS, TONE_CLASS } from "@/lib/status";
import { cn, formatDate, timeAgo } from "@/lib/utils";
import { ROLE_LABEL, ROLE_SHORT } from "@/server/rbac/modules";
import { EmptyLine, ItemRow, Panel, Ring } from "./ui";
import { PHASES, type Dashboard, type DashProject, type Person, type SprintHealth, type WorkItem, type Workload } from "./queries";

/** Sort: blocked, overdue, then actionable, then the rest. */
export function rank(items: WorkItem[]) {
  const score = (i: WorkItem) => (i.blocked ? 0 : i.overdue ? 1 : i.actionable ? 2 : 3);
  return [...items].sort((a, b) => score(a) - score(b) || (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity));
}

// ───────────── Flags ─────────────

export type Flag = { key: string; label: string; value: number; hint: string; icon: React.ReactNode; tone: "brand" | "danger" | "warning" | "info" | "neutral"; href?: string };

const FLAG_TONE: Record<Flag["tone"], string> = {
  brand: "bg-brand-soft text-brand-soft-fg",
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
  neutral: "bg-neutral-soft text-fg-muted",
};

export function FlagRow({ flags }: { flags: Flag[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="action-flags">
      {flags.map((f) => {
        const body = (
          <div className={cn("flex h-full items-center gap-4 rounded-xl border border-border bg-surface p-4 shadow-sm transition-all", f.href && "hover:-translate-y-px hover:border-border-strong hover:shadow-md")}>
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl [&_svg]:size-[18px]", f.value ? FLAG_TONE[f.tone] : FLAG_TONE.neutral)}>{f.icon}</span>
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-fg-muted">{f.label}</div>
              <div className="flex items-baseline gap-2">
                <span className={cn("text-2xl font-semibold tracking-tight tabular-nums", f.value > 0 && f.tone === "danger" && "text-danger")}>{f.value}</span>
                <span className="truncate text-[12px] text-fg-subtle">{f.hint}</span>
              </div>
            </div>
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
          <span key={p} title={STATUS[p]?.label} className={cn("h-1.5 flex-1 rounded-full", i < at ? "bg-brand/50" : i === at ? "bg-brand" : "bg-neutral-soft")} />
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

// ───────────── Lists ─────────────

export function ItemListPanel({
  title, subtitle, items, people, empty, max = 8, testId, id,
}: { title: string; subtitle?: string; items: WorkItem[]; people?: Record<string, Person>; empty: string; max?: number; testId?: string; id?: string }) {
  const shown = items.slice(0, max);
  return (
    <Panel title={title} count={items.length} subtitle={subtitle} testId={testId} id={id}>
      {shown.length ? (
        <>
          <ul>{shown.map((i) => <ItemRow key={i.kind + i.id} item={i} owner={people ? (i.ownerId ? people[i.ownerId] ?? null : null) : undefined} />)}</ul>
          {items.length > max && <p className="mt-1 text-[12px] text-fg-subtle">+{items.length - max} more</p>}
        </>
      ) : (
        <EmptyLine>{empty}</EmptyLine>
      )}
    </Panel>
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
  const parts = [
    c.approvals > 0 && <span key="a" className="text-brand-soft-fg">{c.approvals} to approve</span>,
    c.blocked > 0 && <span key="b" className="text-danger">{c.blocked} blocked</span>,
    c.overdue > 0 && <span key="o" className="text-warning">{c.overdue} overdue</span>,
    c.openBugs > 0 && <span key="g" className="text-fg-muted">{c.openBugs} bugs</span>,
  ].filter(Boolean);
  if (!parts.length) return <span className="inline-flex items-center gap-1 text-[12px] text-success"><Check className="size-3.5" />All clear</span>;
  return <div className="flex flex-col gap-0.5 text-[12px] font-medium">{parts}</div>;
}

export function PortfolioCard({ projects }: { projects: DashProject[] }) {
  return (
    <Panel title="All projects" count={projects.length} subtitle="Development stage, progress, who is involved and what needs attention." testId="portfolio" bodyClassName="overflow-x-auto px-0 py-0">
      <table className="w-full min-w-[900px] text-left text-[13px]">
        <thead className="text-[11.5px] uppercase tracking-wide text-fg-subtle">
          <tr className="border-b border-border">
            <th className="py-2.5 pl-5 pr-4 font-medium">Project</th>
            <th className="w-[210px] py-2.5 pr-6 font-medium">Stage</th>
            <th className="w-[150px] py-2.5 pr-6 font-medium">Progress</th>
            <th className="py-2.5 pr-4 font-medium">Team</th>
            <th className="py-2.5 pr-4 font-medium">Sprint</th>
            <th className="py-2.5 pr-5 font-medium">Needs attention</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {projects.map((p) => (
            <tr key={p.id} data-project={p.key} className="align-middle transition-colors hover:bg-surface-hover">
              <td className="py-3.5 pl-5 pr-4">
                <Link href={`/p/${p.key}/overview`} className="flex items-center gap-2.5 font-medium hover:underline">
                  <ProjectMark name={p.name} color={p.color} /> {p.name}
                </Link>
              </td>
              <td className="py-3.5 pr-6"><PhaseStepper phase={p.phase} /></td>
              <td className="py-3.5 pr-6"><ProgressBar value={p.progress} label={`${p.name} progress`} /></td>
              <td className="py-3.5 pr-4"><TeamByRole team={p.team} /></td>
              <td className="py-3.5 pr-4 text-[12.5px]">
                {p.sprint ? <div><div className="font-medium">{p.sprint.name}</div><div className="text-fg-subtle">{p.sprint.daysLeft}d left</div></div> : <span className="text-fg-subtle">None active</span>}
              </td>
              <td className="py-3.5 pr-5"><CountChips c={p.counts} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

export function MyProjectsCard({ projects }: { projects: DashProject[] }) {
  return (
    <Panel title="My projects" count={projects.length} testId="my-projects" bodyClassName="space-y-3 py-4">
      {projects.map((p) => (
        <Link key={p.id} href={`/p/${p.key}/overview`} data-project={p.key} className="block rounded-lg border border-border p-3.5 transition-all hover:border-border-strong hover:shadow-sm">
          <div className="flex items-center gap-2.5">
            <ProjectMark name={p.name} color={p.color} />
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{p.name}</span>
            {p.myRole && <Pill tone="brand">{ROLE_LABEL[p.myRole]}</Pill>}
          </div>
          <div className="mt-3"><PhaseStepper phase={p.phase} /></div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <AvatarStack people={p.team.flatMap((t) => t.people)} size={20} max={5} />
            <CountChips c={p.counts} />
          </div>
        </Link>
      ))}
    </Panel>
  );
}

// ───────────── Breakdown ─────────────

const BAR_TONE = { neutral: "bg-fg-subtle/40", brand: "bg-brand", info: "bg-info", success: "bg-success", warning: "bg-warning", danger: "bg-danger" } as const;

export function BreakdownCard({ title, subtitle, items, statuses, testId }: { title: string; subtitle?: string; items: WorkItem[]; statuses: string[]; testId?: string }) {
  const counts = statuses.map((s) => ({ s, n: items.filter((i) => i.status === s).length }));
  const total = items.length;
  return (
    <Panel title={title} count={total} subtitle={subtitle} testId={testId} bodyClassName="py-4">
      {total === 0 ? (
        <EmptyLine>Nothing open.</EmptyLine>
      ) : (
        <>
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={counts.map((c) => `${STATUS[c.s]?.label ?? c.s}: ${c.n}`).join(", ")}>
            {counts.filter((c) => c.n).map((c) => <span key={c.s} className={BAR_TONE[STATUS[c.s]?.tone ?? "neutral"]} style={{ flexGrow: c.n }} />)}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {counts.map((c) => (
              <div key={c.s} className="rounded-lg border border-border px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[11.5px] text-fg-muted">
                  <span className={cn("size-2 rounded-full", BAR_TONE[STATUS[c.s]?.tone ?? "neutral"])} />
                  {STATUS[c.s]?.label ?? c.s}
                </div>
                <div className="mt-1 text-xl font-semibold tabular-nums">{c.n}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}

// ───────────── Delivery ─────────────

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "danger" | "warning" }) {
  return (
    <div>
      <div className="text-[11px] text-fg-subtle">{label}</div>
      <div className={cn("text-[14px] font-semibold tabular-nums", tone === "danger" && "text-danger", tone === "warning" && "text-warning")}>{value}</div>
    </div>
  );
}

export function SprintHealthCard({ sprints }: { sprints: SprintHealth[] }) {
  return (
    <Panel title="Sprint health" count={sprints.length} subtitle="Points done against the time used in each active sprint." testId="sprint-health" bodyClassName="space-y-3 py-4">
      {sprints.length === 0 && <EmptyLine>No active sprints.</EmptyLine>}
      {sprints.map((s) => {
        const pct = s.points ? Math.round((s.donePoints / s.points) * 100) : 0;
        const behind = pct + 15 < s.expectedPct;
        return (
          <div key={s.projectKey + s.name} className="flex items-center gap-4 rounded-lg border border-border p-4">
            <div className="relative shrink-0">
              <Ring value={pct} size={64} stroke={6} tone={behind ? "warning" : "success"} label={`${pct}% of points done`} />
              <span className="absolute inset-0 flex items-center justify-center text-[13px] font-semibold tabular-nums">{pct}%</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold">{s.name}</div>
                  <div className="truncate text-[12px] text-fg-muted">{s.projectName}</div>
                </div>
                <span className={cn("inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11.5px] font-medium", behind ? TONE_CLASS.warning : TONE_CLASS.success)}>{behind ? "Behind plan" : "On track"}</span>
              </div>
              <div className="relative mt-3 h-1.5 rounded-full bg-neutral-soft" title={`${s.expectedPct}% of sprint time used`}>
                <div className={cn("h-full rounded-full", behind ? "bg-warning" : "bg-success")} style={{ width: `${pct}%` }} />
                <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-fg/70" style={{ left: `calc(${s.expectedPct}% - 1px)` }} aria-hidden />
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2">
                <Stat label="Points" value={<>{s.donePoints}<span className="text-fg-subtle">/{s.points}</span></>} />
                <Stat label="Tasks" value={<>{s.doneTasks}<span className="text-fg-subtle">/{s.tasks}</span></>} />
                <Stat label="Blocked" value={s.blockedTasks} tone={s.blockedTasks ? "danger" : undefined} />
                <Stat label="Days left" value={s.daysLeft} />
              </div>
            </div>
          </div>
        );
      })}
    </Panel>
  );
}

export function WorkloadCard({ rows, title = "Team workload" }: { rows: Workload[]; title?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.open));
  return (
    <Panel
      title={title}
      count={rows.length}
      subtitle="Open items assigned to each person."
      testId="workload"
      action={
        <div className="hidden items-center gap-3 text-[11px] text-fg-muted sm:flex">
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-brand" />Open</span>
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-warning" />Late</span>
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-danger" />Blocked</span>
        </div>
      }
    >
      <ul className="scroll-fade max-h-[440px] overflow-y-auto pr-1">
        {rows.map((r) => {
          const clear = r.open - r.blocked - Math.max(0, r.overdue - r.blocked);
          return (
            <li key={r.person.id} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-surface-hover">
              <Avatar {...r.person} size={30} />
              <div className="w-[150px] min-w-0 shrink-0">
                <div className="truncate text-[13px] font-medium">{r.person.name ?? r.person.email}</div>
                <div className="truncate text-[11.5px] text-fg-subtle">{r.roles.map((x) => ROLE_LABEL[x as Role] ?? x).join(", ")}</div>
              </div>
              <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-neutral-soft" role="img" aria-label={`${r.open} open, ${r.overdue} late, ${r.blocked} blocked`}>
                <div className="flex h-full gap-px" style={{ width: `${(r.open / max) * 100}%` }}>
                  {clear > 0 && <span className="bg-brand" style={{ flexGrow: clear }} />}
                  {r.overdue - r.blocked > 0 && <span className="bg-warning" style={{ flexGrow: r.overdue - r.blocked }} />}
                  {r.blocked > 0 && <span className="bg-danger" style={{ flexGrow: r.blocked }} />}
                </div>
              </div>
              <span className="w-7 text-right text-[13px] font-semibold tabular-nums">{r.open}</span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

const ENVS = ["DEV", "QA", "UAT", "PROD"] as const;

export function ReleasesCard({ releases }: { releases: Dashboard["releases"] }) {
  return (
    <Panel title="Upcoming releases" count={releases.length} subtitle="How far each release has gone, and who still needs to sign off." testId="releases" bodyClassName="space-y-2.5 py-4">
      {releases.length === 0 && <EmptyLine>No releases planned.</EmptyLine>}
      {releases.map((r) => {
        const reached = ENVS.filter((e) => r.envs.includes(e)).length;
        return (
          <div key={r.id} className="rounded-lg border border-border p-3.5">
            <div className="flex items-center gap-2.5">
              <span className="rounded-md bg-bg-subtle px-2 py-0.5 font-mono text-[12.5px] font-semibold">{r.version}</span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg-muted">{r.projectName}</span>
              <span className={cn("flex shrink-0 items-center gap-1 text-[12px]", r.plannedAt && r.plannedAt < new Date() ? "font-medium text-warning" : "text-fg-subtle")}>
                <CalendarClock className="size-3.5" aria-hidden />
                {r.plannedAt ? formatDate(r.plannedAt) : "Unscheduled"}
              </span>
            </div>
            <div className="mt-3.5 flex items-center" aria-label={`Deployed to ${r.envs.join(", ") || "no environment yet"}`}>
              {ENVS.map((e, i) => {
                const done = r.envs.includes(e);
                return (
                  <div key={e} className={cn("flex items-center", i < ENVS.length - 1 && "flex-1")}>
                    <div className="flex flex-col items-center gap-1">
                      <span className={cn("flex size-5 items-center justify-center rounded-full border-2", done ? "border-success bg-success text-white" : i === reached ? "border-brand bg-surface" : "border-border bg-surface")}>
                        {done && <Check className="size-3" strokeWidth={3} />}
                      </span>
                      <span className={cn("text-[10.5px] font-medium", done ? "text-fg" : "text-fg-subtle")}>{e}</span>
                    </div>
                    {i < ENVS.length - 1 && <span className={cn("mx-1 mb-4 h-0.5 flex-1 rounded-full", i < reached - 1 ? "bg-success" : "bg-border")} />}
                  </div>
                );
              })}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-border pt-2.5 text-[12px]">
              <span className="mr-1 text-fg-subtle">Sign-off</span>
              {r.needs.map((k) => {
                const ok = r.signOffs.includes(k);
                return (
                  <span key={k} className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2 font-medium", ok ? TONE_CLASS.success : "border border-dashed border-border-strong text-fg-muted")}>
                    {ok ? <Check className="size-3" /> : <Clock className="size-3" />}
                    {ROLE_LABEL[k as Role] ?? k}
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </Panel>
  );
}

export function ActivityCard({ activity }: { activity: Dashboard["activity"] }) {
  return (
    <Panel title="Recent activity" bodyClassName="py-4">
      {activity.length === 0 ? (
        <EmptyLine>No activity yet.</EmptyLine>
      ) : (
        <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[13px] before:top-2 before:w-px before:bg-border">
          {activity.map((a) => (
            <li key={a.id} className="relative flex gap-3">
              <Avatar name={a.actor?.name} email={a.actor?.email} image={a.actor?.image} size={26} />
              <div className="min-w-0 text-[13px] leading-5">
                <span className="font-medium">{a.actor?.name ?? "Someone"}</span> <span className="text-fg-muted">{a.summary ?? a.action.toLowerCase()}</span>
                <div className="text-[12px] text-fg-subtle">{a.projectKey && <span className="font-mono">{a.projectKey} · </span>}{timeAgo(a.createdAt)}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

