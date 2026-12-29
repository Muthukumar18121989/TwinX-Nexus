import "server-only";
import type { Module, ProjectPhase, Role } from "@prisma/client";
import { prisma } from "@/server/db";
import { canApproveTech } from "@/server/rbac/tech";
import { upcomingReleases } from "@/features/releases/upcoming";
import { atLeast, buildMatrix, FULL_ACCESS, type AccessMap } from "@/server/rbac/modules";
import { getProjectSummaries } from "@/features/projects/queries";

/**
 * Role dashboards. Everything is read once for the projects the user can open, filtered by the
 * permission matrix per project, then sliced into widgets in memory (project data is small).
 */

export type DashUser = { id: string; name: string | null; email: string; isAdmin: boolean; isProjectHead: boolean; organizationId: string };
export type Person = { id: string; name: string | null; email: string; image: string | null };

export type ItemKind = "task" | "design" | "build" | "requirement" | "api" | "defect" | "release" | "adr" | "contract";
export type WorkItem = {
  id: string; kind: ItemKind; module: Module; code: string; title: string; status: string;
  projectId: string; projectKey: string; projectName: string; projectColor: string | null;
  ownerId: string | null; due: Date | null; href: string;
  blocked: boolean; blockedReason: string | null; overdue: boolean;
  /** Open and in the owner's hands (not waiting on a reviewer or tester). */
  actionable: boolean;
  /** Waiting for someone with Approve on its module. */
  inReview: boolean;
  severity?: string;
  percent?: number;
  signOffs?: Record<string, unknown>;
};

export type ApprovalItem = WorkItem & { approveAs: string };

export type DashProject = {
  id: string; key: string; name: string; color: string | null; phase: ProjectPhase; description: string | null;
  myRole: Role | null; access: AccessMap; progress: number; screensTotal: number; screensBuilt: number;
  team: { role: Role; people: Person[] }[];
  sprint: SprintHealth | null; nextRelease: { version: string; plannedAt: Date | null } | null;
  counts: { approvals: number; blocked: number; overdue: number; openBugs: number };
};

export type SprintHealth = {
  projectKey: string; projectName: string; name: string; endDate: Date; daysLeft: number;
  points: number; donePoints: number; tasks: number; doneTasks: number; blockedTasks: number; expectedPct: number;
};

export type Workload = { person: Person; roles: string[]; open: number; blocked: number; overdue: number };

export const PHASES: ProjectPhase[] = ["DISCOVERY", "REQUIREMENTS", "DESIGN", "DEVELOPMENT", "TESTING", "RELEASE", "LIVE"];

const OPEN_DEFECT = ["OPEN", "IN_PROGRESS", "REOPENED"] as const;
const RELEASE_APPROVERS = ["PO", "ARCHITECT"];
const day = 86_400_000;

export async function loadDashboard(user: DashUser) {
  const now = new Date();
  const isHead = user.isAdmin || user.isProjectHead;

  const projects = await prisma.project.findMany({
    where: { organizationId: user.organizationId, archivedAt: null, ...(isHead ? {} : { members: { some: { userId: user.id } } }) },
    include: { members: { include: { user: { select: { id: true, name: true, email: true, image: true } } } } },
    orderBy: { updatedAt: "desc" },
  });
  const ids = projects.map((p) => p.id);
  const perms = await prisma.rolePermission.findMany({ where: { organizationId: user.organizationId } });

  const accessBy = new Map<string, { role: Role | null; access: AccessMap }>();
  for (const p of projects) {
    const role = p.members.find((m) => m.userId === user.id)?.role ?? null;
    const access = isHead ? FULL_ACCESS : buildMatrix(perms.filter((r) => r.projectId === null || r.projectId === p.id))[role!];
    accessBy.set(p.id, { role, access });
  }
  const canSee = (projectId: string, m: Module) => atLeast(accessBy.get(projectId)?.access[m], "VIEW");
  const canApprove = (projectId: string, m: Module) => atLeast(accessBy.get(projectId)?.access[m], "APPROVE");
  const visible = (m: Module) => ids.filter((id) => canSee(id, m));

  const [tasks, screens, reqs, apis, adrs, defects, releases, sprints, summaries, activity] = await Promise.all([
    prisma.task.findMany({ where: { projectId: { in: visible("SPRINTS") }, status: { not: "DONE" } } }),
    prisma.screen.findMany({ where: { projectId: { in: [...new Set([...visible("UX"), ...visible("FRONTEND")])] } } }),
    prisma.requirement.findMany({ where: { projectId: { in: visible("REQUIREMENTS") }, status: { not: "APPROVED" } } }),
    prisma.api.findMany({ where: { projectId: { in: visible("BACKEND") }, OR: [{ status: { not: "DONE" } }, { contractStatus: { in: ["IN_REVIEW", "CHANGES_REQUESTED"] } }] } }),
    prisma.adr.findMany({ where: { projectId: { in: visible("ARCHITECTURE") }, status: { not: "APPROVED" } } }),
    prisma.defect.findMany({ where: { projectId: { in: visible("TESTING") }, status: { in: [...OPEN_DEFECT] } } }),
    prisma.release.findMany({ where: { projectId: { in: visible("DEPLOYMENTS") } }, include: { deployments: { select: { environment: true, status: true } } }, orderBy: { plannedAt: "asc" } }),
    prisma.sprint.findMany({ where: { projectId: { in: visible("SPRINTS") }, status: "ACTIVE" }, include: { tasks: { select: { status: true, points: true } } } }),
    getProjectSummaries(ids),
    prisma.auditLog.findMany({ where: { projectId: { in: ids } }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);

  const proj = new Map(projects.map((p) => [p.id, p]));
  const base = (projectId: string, slug: string) => {
    const p = proj.get(projectId)!;
    return { projectId, projectKey: p.key, projectName: p.name, projectColor: p.color, href: `/p/${p.key}/${slug}` };
  };
  const late = (d: Date | null | undefined) => !!d && d.getTime() < now.getTime();

  const items: WorkItem[] = [];
  for (const t of tasks)
    items.push({
      ...base(t.projectId, "sprints"), id: t.id, kind: "task", module: "SPRINTS", code: t.code, title: t.title, status: t.status,
      ownerId: t.assigneeId, due: t.dueDate, blocked: t.status === "BLOCKED", blockedReason: null, overdue: late(t.dueDate),
      actionable: t.status !== "BLOCKED", inReview: false,
    });
  for (const s of screens) {
    if (canSee(s.projectId, "UX") && s.designStatus !== "HANDED_OFF")
      items.push({
        ...base(s.projectId, `ux/screens/${s.code}`), id: `${s.id}:design`, kind: "design", module: "UX", code: s.code, title: s.name, status: s.designStatus,
        ownerId: s.designerId, due: null, blocked: false, blockedReason: null, overdue: false,
        actionable: s.designStatus === "WIREFRAME" || s.designStatus === "IN_DESIGN" || s.designStatus === "APPROVED",
        inReview: s.designStatus === "IN_REVIEW",
      });
    const designReady = s.designStatus === "APPROVED" || s.designStatus === "HANDED_OFF";
    if (canSee(s.projectId, "FRONTEND") && s.buildStatus !== "DONE" && (designReady || s.buildStatus !== "NOT_STARTED"))
      items.push({
        ...base(s.projectId, `frontend?open=${s.id}`), id: `${s.id}:build`, kind: "build", module: "FRONTEND", code: s.code, title: s.name, status: s.buildStatus,
        ownerId: s.developerId, due: s.dueDate, blocked: !!s.blockers, blockedReason: s.blockers, overdue: late(s.dueDate),
        actionable: !s.blockers && s.buildStatus !== "QA", inReview: false, percent: s.buildPercent,
      });
  }
  for (const r of reqs)
    items.push({
      ...base(r.projectId, "requirements"), id: r.id, kind: "requirement", module: "REQUIREMENTS", code: r.code, title: r.title, status: r.status,
      ownerId: r.ownerId, due: null, blocked: false, blockedReason: null, overdue: false,
      actionable: r.status === "DRAFT" || r.status === "CHANGES_REQUESTED", inReview: r.status === "IN_REVIEW",
    });
  for (const a of apis) {
    const api = { ...base(a.projectId, `backend?open=${a.id}`), code: a.code, title: `${a.method} ${a.path}`, ownerId: a.ownerId, due: null, blocked: false, blockedReason: null, overdue: false };
    if (a.contractStatus === "IN_REVIEW" || a.contractStatus === "CHANGES_REQUESTED")
      items.push({ ...api, id: `${a.id}:contract`, kind: "contract", module: "BACKEND", status: a.contractStatus, actionable: a.contractStatus === "CHANGES_REQUESTED", inReview: a.contractStatus === "IN_REVIEW" });
    if (a.status !== "DONE") items.push({ ...api, id: a.id, kind: "api", module: "BACKEND", status: a.status, actionable: a.status !== "QA", inReview: false });
  }
  for (const a of adrs)
    items.push({
      ...base(a.projectId, `architecture?open=${a.id}`), id: a.id, kind: "adr", module: "ARCHITECTURE", code: a.code, title: a.title, status: a.status,
      ownerId: a.authorId, due: null, blocked: false, blockedReason: null, overdue: false, actionable: a.status !== "IN_REVIEW", inReview: a.status === "IN_REVIEW",
    });
  for (const d of defects)
    items.push({
      ...base(d.projectId, "testing"), id: d.id, kind: "defect", module: "TESTING", code: d.code, title: d.title, status: d.status,
      ownerId: d.assigneeId, due: null, blocked: false, blockedReason: null, overdue: false, actionable: true, inReview: false, severity: d.severity,
    });
  const upcoming = upcomingReleases(releases);
  for (const r of upcoming)
    items.push({
      ...base(r.projectId, "deployments"), id: r.id, kind: "release", module: "DEPLOYMENTS", code: r.version, title: r.notes && r.notes !== `Release ${r.version}` ? r.notes : `Release ${r.version}`,
      status: "PLANNED", ownerId: null, due: r.plannedAt, blocked: false, blockedReason: null, overdue: late(r.plannedAt),
      actionable: false, inReview: false, signOffs: (r.signOffs ?? {}) as Record<string, unknown>,
    });

  // ── Approvals the user can give ──
  const approvals: ApprovalItem[] = [];
  for (const it of items) {
    const { role } = accessBy.get(it.projectId)!;
    // Decisions and API contracts are signed off by the architect; everything else follows the module's Approve level.
    const technical = it.kind === "adr" || it.kind === "contract";
    if (technical ? !canApproveTech(accessBy.get(it.projectId)!) : !canApprove(it.projectId, it.module)) continue;
    if (it.inReview) approvals.push({ ...it, approveAs: role ?? "HEAD" });
    if (it.kind === "release") {
      const key = isHead && !role ? "HEAD" : role!;
      const soon = !it.due || it.due.getTime() - now.getTime() < 21 * day;
      // Heads only see releases still missing a required sign-off; they can sign as an override.
      const pending = key === "HEAD" ? !it.signOffs?.HEAD && RELEASE_APPROVERS.some((k) => !it.signOffs?.[k]) : !it.signOffs?.[key];
      if (soon && pending) approvals.push({ ...it, approveAs: key });
    }
  }

  // ── People ──
  const people = new Map<string, Person>();
  for (const p of projects) for (const m of p.members) people.set(m.userId, m.user);

  const workloadFor = (projectIds: string[]): Workload[] => {
    const set = new Set(projectIds);
    const rows = new Map<string, Workload>();
    for (const p of projects.filter((p) => set.has(p.id)))
      for (const m of p.members) {
        const w = rows.get(m.userId) ?? { person: m.user, roles: [], open: 0, blocked: 0, overdue: 0 };
        if (!w.roles.includes(m.role)) w.roles.push(m.role);
        rows.set(m.userId, w);
      }
    for (const it of items) {
      // A contract is part of its API, which is already counted.
      if (it.kind === "contract" || !set.has(it.projectId) || !it.ownerId || !rows.has(it.ownerId)) continue;
      const w = rows.get(it.ownerId)!;
      w.open++;
      if (it.blocked) w.blocked++;
      if (it.overdue) w.overdue++;
    }
    return [...rows.values()].sort((a, b) => b.open - a.open);
  };

  const sprintHealth: SprintHealth[] = sprints.map((s) => {
    const p = proj.get(s.projectId)!;
    const points = s.tasks.reduce((n, t) => n + (t.points ?? 0), 0);
    const donePoints = s.tasks.filter((t) => t.status === "DONE").reduce((n, t) => n + (t.points ?? 0), 0);
    const span = Math.max(1, s.endDate.getTime() - s.startDate.getTime());
    return {
      projectKey: p.key, projectName: p.name, name: s.name, endDate: s.endDate,
      daysLeft: Math.max(0, Math.ceil((s.endDate.getTime() - now.getTime()) / day)),
      points, donePoints, tasks: s.tasks.length, doneTasks: s.tasks.filter((t) => t.status === "DONE").length,
      blockedTasks: s.tasks.filter((t) => t.status === "BLOCKED").length,
      expectedPct: Math.min(100, Math.max(0, Math.round(((now.getTime() - s.startDate.getTime()) / span) * 100))),
    };
  });

  const dashProjects: DashProject[] = projects.map((p) => {
    const s = summaries.get(p.id)!;
    const mine = items.filter((i) => i.projectId === p.id);
    const byRole = new Map<Role, Person[]>();
    for (const m of p.members) byRole.set(m.role, [...(byRole.get(m.role) ?? []), m.user]);
    const rel = upcoming.find((r) => r.projectId === p.id);
    return {
      id: p.id, key: p.key, name: p.name, color: p.color, phase: p.phase, description: p.description,
      myRole: accessBy.get(p.id)!.role, access: accessBy.get(p.id)!.access,
      progress: s.progress, screensTotal: s.screensTotal, screensBuilt: s.screensBuilt,
      team: [...byRole.entries()].map(([role, people]) => ({ role, people })),
      sprint: sprintHealth.find((h) => h.projectKey === p.key) ?? null,
      nextRelease: rel ? { version: rel.version, plannedAt: rel.plannedAt } : null,
      counts: {
        approvals: approvals.filter((a) => a.projectId === p.id).length,
        blocked: mine.filter((i) => i.blocked).length,
        overdue: mine.filter((i) => i.overdue).length,
        openBugs: mine.filter((i) => i.kind === "defect").length,
      },
    };
  });

  const roles = [...new Set(projects.map((p) => accessBy.get(p.id)!.role).filter(Boolean))] as Role[];
  const pmProjectIds = projects.filter((p) => accessBy.get(p.id)!.role === "PM").map((p) => p.id);
  const myItems = items.filter((i) => i.ownerId === user.id);
  const actors = new Map((await prisma.user.findMany({ where: { id: { in: activity.map((a) => a.actorId) } }, select: { id: true, name: true, email: true, image: true } })).map((u) => [u.id, u]));

  return {
    isHead,
    roles,
    projects: dashProjects,
    items,
    myItems,
    approvals,
    sprintHealth,
    pmProjectIds,
    workload: isHead ? workloadFor(ids) : pmProjectIds.length ? workloadFor(pmProjectIds) : [],
    releases: upcoming.map((r) => ({
      id: r.id, version: r.version, projectKey: proj.get(r.projectId)!.key, projectName: proj.get(r.projectId)!.name, plannedAt: r.plannedAt,
      envs: r.deployments.filter((d) => d.status === "SUCCESS").map((d) => d.environment),
      signOffs: Object.keys((r.signOffs ?? {}) as object), needs: RELEASE_APPROVERS,
    })),
    activity: activity.map((a) => ({ ...a, actor: actors.get(a.actorId) ?? null, projectKey: a.projectId ? proj.get(a.projectId)?.key ?? null : null })),
    people: [...people.values()],
  };
}

export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;
