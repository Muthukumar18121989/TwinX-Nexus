import "server-only";
import type { ApprovalState, EntityType, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { notifyApprovers, notifyUser } from "@/server/notify";
import type { ProjectContext } from "@/server/rbac/access";
import { atLeast } from "@/server/rbac/modules";

export type ReqTransition = "submit" | "withdraw" | "approve" | "changes" | "reopen";

const RULES: Record<ReqTransition, { from: ApprovalState[]; to: ApprovalState; level: "EDIT" | "APPROVE" }> = {
  submit: { from: ["DRAFT", "CHANGES_REQUESTED"], to: "IN_REVIEW", level: "EDIT" },
  withdraw: { from: ["IN_REVIEW"], to: "DRAFT", level: "EDIT" },
  approve: { from: ["IN_REVIEW"], to: "APPROVED", level: "APPROVE" },
  changes: { from: ["IN_REVIEW"], to: "CHANGES_REQUESTED", level: "APPROVE" },
  reopen: { from: ["APPROVED"], to: "DRAFT", level: "EDIT" },
};

export function snapshotOf(r: { code: string; title: string; description: unknown; descriptionText: string | null; type: string; priority: string; acceptanceCriteria: unknown; ownerId: string | null; version: number }) {
  return {
    code: r.code, title: r.title, description: r.description ?? null, descriptionText: r.descriptionText, type: r.type,
    priority: r.priority, acceptanceCriteria: r.acceptanceCriteria ?? [], ownerId: r.ownerId, version: r.version,
  };
}

/**
 * The one place a requirement changes workflow state. Used by the register and the dashboard.
 * Approving locks it and stores a frozen revision; reopening starts the next version as a draft.
 */
export async function transitionRequirement(ctx: ProjectContext, id: string, action: ReqTransition, comment?: string) {
  const rule = RULES[action];
  if (!atLeast(ctx.access.REQUIREMENTS, rule.level)) throw new Error(rule.level === "APPROVE" ? "Only approvers can do that." : "You can't edit requirements.");
  if ((action === "changes") && !comment?.trim()) throw new Error("Say what needs to change.");
  const req = await prisma.requirement.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
  if (!rule.from.includes(req.status)) throw new Error(`This requirement is ${req.status.toLowerCase().replace("_", " ")}, so it can't be ${action === "reopen" ? "reopened" : action === "submit" ? "submitted" : action + "d"}.`);

  const data: Prisma.RequirementUpdateInput = { status: rule.to };
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  if (action === "approve") {
    const snap = snapshotOf(req);
    data.lockedAt = new Date();
    data.snapshot = snap;
    ops.push(prisma.requirementRevision.create({ data: { projectId: ctx.project.id, requirementId: id, version: req.version, snapshot: snap, approvedById: ctx.user.id } }));
  }
  if (action === "reopen") {
    data.lockedAt = null;
    data.version = req.version + 1;
  }
  await prisma.$transaction([
    prisma.requirement.update({ where: { id }, data }),
    prisma.approval.create({ data: { projectId: ctx.project.id, entityType: "REQUIREMENT", entityId: id, fromState: req.status, toState: rule.to, actorId: ctx.user.id, comment: comment?.trim() || null } }),
    ...ops,
  ]);

  const label = `${req.code} · ${req.title}`;
  const href = `/p/${ctx.project.key}/requirements?open=${id}`;
  const verbs: Record<ReqTransition, string> = {
    submit: "submitted for review", withdraw: "withdrew from review", approve: "approved", changes: "requested changes on", reopen: `started version ${req.version + 1} of`,
  };
  await audit({
    actorId: ctx.user.id, projectId: ctx.project.id, action: action === "approve" ? "APPROVE" : "UPDATE", entityType: "Requirement", entityId: id,
    summary: `${verbs[action]} ${label}`,
    before: { status: req.status, version: req.version }, after: { status: rule.to, version: action === "reopen" ? req.version + 1 : req.version },
  });
  if (action === "submit") await notifyApprovers(ctx.project, "REQUIREMENTS", { kind: "APPROVAL_REQUESTED", title: `${req.code} is waiting for your review`, href }, ctx.user.id);
  if (action === "approve") await notifyUser(req.ownerId, ctx.project.id, { kind: "STATUS_CHANGED", title: `${req.code} was approved`, href }, ctx.user.id);
  if (action === "changes") await notifyUser(req.ownerId, ctx.project.id, { kind: "STATUS_CHANGED", title: `Changes requested on ${req.code}`, href }, ctx.user.id);
}

/** Linked records for the traceability panel, resolved to names and statuses. Both link directions count. */
export async function getTraceability(projectId: string, type: EntityType, id: string) {
  const links = await prisma.entityLink.findMany({
    where: { projectId, OR: [{ fromType: type, fromId: id }, { toType: type, toId: id }] },
  });
  const targets = links.map((l) => (l.fromType === type && l.fromId === id ? { type: l.toType, id: l.toId } : { type: l.fromType, id: l.fromId }));
  const ids = (t: EntityType) => targets.filter((x) => x.type === t).map((x) => x.id);
  const [screens, tasks, tests, releases, epics, features, stories, reqs, docs] = await Promise.all([
    prisma.screen.findMany({ where: { projectId, id: { in: ids("SCREEN") } }, select: { id: true, code: true, name: true, designStatus: true, buildStatus: true } }),
    prisma.task.findMany({ where: { projectId, id: { in: ids("TASK") } }, select: { id: true, code: true, title: true, status: true } }),
    prisma.testCase.findMany({ where: { projectId, id: { in: ids("TEST_CASE") } }, select: { id: true, code: true, title: true, runs: { orderBy: { executedAt: "desc" }, take: 1, select: { result: true } } } }),
    prisma.release.findMany({ where: { projectId, id: { in: ids("RELEASE") } }, select: { id: true, version: true, deployments: { orderBy: { deployedAt: "desc" }, take: 1, select: { environment: true, status: true } } } }),
    prisma.epic.findMany({ where: { projectId, id: { in: ids("EPIC") } }, select: { id: true, code: true, title: true, status: true } }),
    prisma.feature.findMany({ where: { projectId, id: { in: ids("FEATURE") } }, select: { id: true, code: true, title: true, status: true } }),
    prisma.userStory.findMany({ where: { projectId, id: { in: ids("USER_STORY") } }, select: { id: true, code: true, iWant: true, status: true } }),
    prisma.requirement.findMany({ where: { projectId, id: { in: ids("REQUIREMENT") } }, select: { id: true, code: true, title: true, status: true } }),
    prisma.document.findMany({ where: { projectId, id: { in: ids("DOCUMENT") } }, select: { id: true, title: true } }),
  ]);
  return {
    screens: screens.map((s) => ({ id: s.id, code: s.code, title: s.name, status: s.designStatus, status2: s.buildStatus })),
    tasks: tasks.map((t) => ({ id: t.id, code: t.code, title: t.title, status: t.status })),
    tests: tests.map((t) => ({ id: t.id, code: t.code, title: t.title, status: t.runs[0]?.result ?? "NOT_RUN" })),
    releases: releases.map((r) => ({ id: r.id, code: r.version, title: r.deployments[0] ? `Latest: ${r.deployments[0].environment}` : "Not deployed", status: r.deployments[0]?.status ?? "PLANNED" })),
    epics: epics.map((e) => ({ id: e.id, code: e.code, title: e.title, status: e.status })),
    features: features.map((e) => ({ id: e.id, code: e.code, title: e.title, status: e.status })),
    stories: stories.map((s) => ({ id: s.id, code: s.code, title: s.iWant, status: s.status })),
    requirements: reqs.map((r) => ({ id: r.id, code: r.code, title: r.title, status: r.status })),
    documents: docs.map((d) => ({ id: d.id, code: "DOC", title: d.title, status: "" })),
  };
}
export type Traceability = Awaited<ReturnType<typeof getTraceability>>;
