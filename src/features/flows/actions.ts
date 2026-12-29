"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ApprovalState } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAccess, type ProjectContext } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { nextCode } from "@/server/codes";
import { notifyApprovers, notifyUser } from "@/server/notify";
import { fail, refreshUx, type Result } from "@/server/action";

const flowIn = z.object({
  name: z.string().trim().min(3, "Give the flow a name of at least 3 characters").max(120),
  persona: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
});

async function editableFlow(ctx: ProjectContext, id: string) {
  const f = await prisma.userFlow.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
  if (f.status === "IN_REVIEW") throw new Error(`${f.code} is in review. Withdraw it to make changes.`);
  if (f.status === "APPROVED") throw new Error(`${f.code} is approved. Reopen it to make changes.`);
  return f;
}

export async function createFlow(projectKey: string, input: z.input<typeof flowIn>): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const d = flowIn.parse(input);
    const f = await prisma.$transaction(async (tx) => {
      const code = await nextCode(ctx.project.id, ctx.project.key, "FLOW", tx);
      return tx.userFlow.create({
        data: { projectId: ctx.project.id, code, name: d.name, persona: d.persona || null, description: d.description || null, ownerId: ctx.user.id, nodes: { create: { id: randomUUID(), kind: "START", label: "Start", x: 0, y: 0 } } },
      });
    });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "CREATE", entityType: "UserFlow", entityId: f.id, summary: `created flow ${f.code} · ${f.name}` });
    refreshUx(ctx.project.key);
    return { ok: true, data: { id: f.id } };
  } catch (e) { return fail(e); }
}

export async function updateFlow(projectKey: string, id: string, patch: Partial<z.input<typeof flowIn>>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const d = flowIn.partial().parse(patch);
    const before = await editableFlow(ctx, id);
    const after = await prisma.userFlow.update({ where: { id }, data: { ...(d.name !== undefined && { name: d.name }), ...(d.persona !== undefined && { persona: d.persona || null }), ...(d.description !== undefined && { description: d.description || null }) } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "UserFlow", entityId: id, summary: `updated ${after.code} · ${after.name}`, ...diff(before as never, after as never) });
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function setFlowStories(projectKey: string, id: string, storyIds: string[]): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    if (ctx.access.REQUIREMENTS === "NONE") throw new Error("You don't have access to user stories.");
    const f = await prisma.userFlow.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    const unique = [...new Set(storyIds)];
    if ((await prisma.userStory.count({ where: { projectId: ctx.project.id, id: { in: unique } } })) !== unique.length) throw new Error("Some of those stories aren't in this project.");
    await prisma.userFlow.update({ where: { id }, data: { stories: { set: unique.map((sid) => ({ id: sid })) } } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "UserFlow", entityId: id, summary: `linked ${unique.length} user stor${unique.length === 1 ? "y" : "ies"} to ${f.code}` });
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

const rowId = z.string().regex(/^[\w-]{1,64}$/);
const coord = z.number().finite().min(-100000).max(100000);
const graphIn = z.object({
  nodes: z.array(z.object({ id: rowId, kind: z.enum(["START", "SCREEN", "ACTION", "DECISION", "END"]), label: z.string().trim().max(200), x: coord, y: coord, screenId: z.string().nullable() })).max(300, "A flow can hold up to 300 steps."),
  edges: z.array(z.object({ id: rowId, sourceId: rowId, targetId: rowId, label: z.string().trim().max(120).nullable() })).max(600, "A flow can hold up to 600 connections."),
});
export type FlowGraph = z.infer<typeof graphIn>;

/** Saves the whole canvas. `baseVersion` is the version the editor loaded; if someone saved since, nothing is overwritten. */
export async function saveFlowGraph(projectKey: string, id: string, baseVersion: number, input: FlowGraph): Promise<Result<{ version: number }> | { ok: false; error: string; conflict: true }> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const g = graphIn.parse(input);
    const f = await editableFlow(ctx, id);
    const ids = new Set(g.nodes.map((n) => n.id));
    if (g.edges.some((e) => !ids.has(e.sourceId) || !ids.has(e.targetId))) throw new Error("A connection points to a step that no longer exists.");
    const screenIds = [...new Set(g.nodes.map((n) => n.screenId).filter((x): x is string => !!x))];
    if ((await prisma.screen.count({ where: { projectId: ctx.project.id, id: { in: screenIds } } })) !== screenIds.length) throw new Error("One of the linked screens was deleted. Refresh the page.");
    const saved = await prisma.$transaction(async (tx) => {
      const { count } = await tx.userFlow.updateMany({ where: { id, graphVersion: baseVersion, status: f.status }, data: { graphVersion: { increment: 1 } } });
      if (!count) return false;
      await tx.flowEdge.deleteMany({ where: { flowId: id } });
      await tx.flowNode.deleteMany({ where: { flowId: id } });
      await tx.flowNode.createMany({ data: g.nodes.map((n) => ({ ...n, screenId: n.kind === "SCREEN" ? n.screenId : null, flowId: id })) });
      await tx.flowEdge.createMany({ data: g.edges.map((e) => ({ ...e, label: e.label || null, flowId: id })) });
      return true;
    });
    if (!saved) return { ok: false, conflict: true, error: "Someone else changed this flow while you were editing. Reload to get their version." };
    // Autosave fires often: keep one audit entry per person per flow every 10 minutes.
    const recent = await prisma.auditLog.count({ where: { projectId: ctx.project.id, entityId: id, actorId: ctx.user.id, summary: { startsWith: "edited the canvas" }, createdAt: { gt: new Date(Date.now() - 600_000) } } });
    if (!recent) await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "UserFlow", entityId: id, summary: `edited the canvas of ${f.code} · ${f.name}`, after: { steps: g.nodes.length, connections: g.edges.length } });
    return { ok: true, data: { version: baseVersion + 1 } };
  } catch (e) { return fail(e); }
}

const NEXT: Record<ApprovalState, ApprovalState[]> = { DRAFT: ["IN_REVIEW"], CHANGES_REQUESTED: ["IN_REVIEW"], IN_REVIEW: ["APPROVED", "CHANGES_REQUESTED", "DRAFT"], APPROVED: ["DRAFT"] };

export async function setFlowStatus(projectKey: string, id: string, to: ApprovalState, comment?: string): Promise<Result> {
  try {
    const decide = to === "APPROVED" || to === "CHANGES_REQUESTED";
    const ctx = await requireAccess(projectKey, "UX", decide ? "APPROVE" : "EDIT");
    const note = comment?.trim() || null;
    if (to === "CHANGES_REQUESTED" && !note) throw new Error("Say what needs to change.");
    const f = await prisma.userFlow.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    if (!NEXT[f.status].includes(to)) throw new Error(`${f.code} has already moved on. Refresh to see its current status.`);
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.userFlow.updateMany({ where: { id, status: f.status }, data: { status: to } });
      if (!count) throw new Error(`Someone else just changed ${f.code}. Refresh and try again.`);
      await tx.approval.create({ data: { projectId: ctx.project.id, entityType: "USER_FLOW", entityId: id, fromState: f.status, toState: to, actorId: ctx.user.id, comment: note } });
    });
    const verb = to === "IN_REVIEW" ? "submitted" : to === "APPROVED" ? "approved" : to === "CHANGES_REQUESTED" ? "requested changes on" : f.status === "APPROVED" ? "reopened" : "withdrew";
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: to === "APPROVED" ? "APPROVE" : "UPDATE", entityType: "UserFlow", entityId: id, summary: `${verb} flow ${f.code} · ${f.name}`, before: { status: f.status }, after: { status: to } });
    const href = `/p/${ctx.project.key}/ux/flows/${id}`;
    if (to === "IN_REVIEW") await notifyApprovers(ctx.project, "UX", { kind: "APPROVAL_REQUESTED", title: `Flow ${f.code} · ${f.name} is ready for review`, href }, ctx.user.id);
    if (decide) await notifyUser(f.ownerId, ctx.project.id, { kind: "STATUS_CHANGED", title: to === "APPROVED" ? `Flow ${f.code} was approved` : `Changes requested on flow ${f.code}`, href }, ctx.user.id);
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deleteFlow(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const f = await editableFlow(ctx, id);
    const target = { projectId: ctx.project.id, entityType: "USER_FLOW" as const, entityId: id };
    await prisma.$transaction([
      prisma.screen.updateMany({ where: { projectId: ctx.project.id, flowId: id }, data: { flowId: null } }),
      prisma.comment.deleteMany({ where: target }),
      prisma.approval.deleteMany({ where: target }),
      prisma.userFlow.delete({ where: { id } }),
    ]);
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "UserFlow", entityId: id, summary: `deleted flow ${f.code} · ${f.name}`, before: { name: f.name, persona: f.persona } });
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}
