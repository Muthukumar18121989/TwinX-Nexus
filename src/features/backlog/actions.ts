"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ApprovalState, EntityType } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAccess, type ProjectContext } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { nextCode } from "@/server/codes";
import { notifyApprovers, notifyUser } from "@/server/notify";
import { getTraceability } from "@/features/requirements/service";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } =>
  e instanceof z.ZodError ? { ok: false, error: e.issues[0]?.message ?? "Invalid input" } : { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };

export type BacklogKind = "EPIC" | "FEATURE" | "USER_STORY";
const LABEL: Record<BacklogKind, string> = { EPIC: "Epic", FEATURE: "Feature", USER_STORY: "Story" };
const ENTITY: Record<BacklogKind, string> = { EPIC: "Epic", FEATURE: "Feature", USER_STORY: "UserStory" };

const refresh = (key: string) => {
  revalidatePath(`/p/${key}/requirements`, "layout");
  revalidatePath("/dashboard");
};

const criteria = z.array(z.string().trim().min(1).max(500)).max(30).optional();
const epicIn = z.object({ title: z.string().trim().min(3, "Give it a title of at least 3 characters").max(200), description: z.string().trim().max(5000).optional().nullable(), ownerId: z.string().optional().nullable() });
const featureIn = z.object({ epicId: z.string().min(1, "Pick an epic"), title: z.string().trim().min(3, "Give it a title of at least 3 characters").max(200), description: z.string().trim().max(5000).optional().nullable() });
const storyIn = z.object({
  featureId: z.string().min(1, "Pick a feature"),
  asA: z.string().trim().min(2, "Who is this for? Fill in “As a”").max(200),
  iWant: z.string().trim().min(3, "Fill in “I want”").max(500),
  soThat: z.string().trim().min(3, "Fill in “So that”").max(500),
  acceptanceCriteria: criteria,
  points: z.number().int().min(0).max(100).nullable().optional(),
});

export type BacklogInput =
  | { kind: "EPIC"; data: z.input<typeof epicIn> }
  | { kind: "FEATURE"; data: z.input<typeof featureIn> }
  | { kind: "USER_STORY"; data: z.input<typeof storyIn> };

async function find(ctx: ProjectContext, kind: BacklogKind, id: string) {
  const where = { id, projectId: ctx.project.id };
  if (kind === "EPIC") return prisma.epic.findFirstOrThrow({ where });
  if (kind === "FEATURE") return prisma.feature.findFirstOrThrow({ where });
  return prisma.userStory.findFirstOrThrow({ where });
}
const titleOf = (r: { title?: string; iWant?: string }) => r.title ?? r.iWant ?? "";

export async function createBacklogItem(projectKey: string, input: BacklogInput): Promise<Result<{ id: string; code: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const p = ctx.project.id;
    const item = await prisma.$transaction(async (tx) => {
      if (input.kind === "EPIC") {
        const d = epicIn.parse(input.data);
        const code = await nextCode(p, ctx.project.key, "EPIC", tx);
        return tx.epic.create({ data: { projectId: p, code, title: d.title, description: d.description || null, ownerId: d.ownerId || ctx.user.id } });
      }
      if (input.kind === "FEATURE") {
        const d = featureIn.parse(input.data);
        if (!(await tx.epic.count({ where: { id: d.epicId, projectId: p } }))) throw new Error("That epic isn't in this project.");
        const code = await nextCode(p, ctx.project.key, "FEAT", tx);
        return tx.feature.create({ data: { projectId: p, epicId: d.epicId, code, title: d.title, description: d.description || null } });
      }
      const d = storyIn.parse(input.data);
      if (!(await tx.feature.count({ where: { id: d.featureId, projectId: p } }))) throw new Error("That feature isn't in this project.");
      const code = await nextCode(p, ctx.project.key, "STORY", tx);
      return tx.userStory.create({ data: { projectId: p, featureId: d.featureId, code, asA: d.asA, iWant: d.iWant, soThat: d.soThat, acceptanceCriteria: d.acceptanceCriteria ?? [], points: d.points ?? null } });
    });
    await audit({ actorId: ctx.user.id, projectId: p, action: "CREATE", entityType: ENTITY[input.kind], entityId: item.id, summary: `created ${item.code} · ${titleOf(item as never)}`, after: item as unknown as Record<string, unknown> });
    refresh(ctx.project.key);
    return { ok: true, data: { id: item.id, code: item.code } };
  } catch (e) {
    return fail(e);
  }
}

export async function updateBacklogItem(projectKey: string, kind: BacklogKind, id: string, patch: Record<string, unknown>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const before = await find(ctx, kind, id);
    if (before.status === "APPROVED" || before.status === "IN_REVIEW")
      throw new Error(before.status === "APPROVED" ? `${before.code} is approved. Move it back to draft to change it.` : `${before.code} is in review. Withdraw it to make changes.`);
    let after: typeof before;
    if (kind === "EPIC") {
      const d = epicIn.partial().parse(patch);
      after = await prisma.epic.update({ where: { id }, data: { ...(d.title !== undefined && { title: d.title }), ...(d.description !== undefined && { description: d.description || null }), ...(d.ownerId !== undefined && { ownerId: d.ownerId || null }) } });
    } else if (kind === "FEATURE") {
      const d = featureIn.partial().parse(patch);
      if (d.epicId && !(await prisma.epic.count({ where: { id: d.epicId, projectId: ctx.project.id } }))) throw new Error("That epic isn't in this project.");
      after = await prisma.feature.update({ where: { id }, data: { ...(d.title !== undefined && { title: d.title }), ...(d.description !== undefined && { description: d.description || null }), ...(d.epicId && { epicId: d.epicId }) } });
    } else {
      const d = storyIn.partial().parse(patch);
      if (d.featureId && !(await prisma.feature.count({ where: { id: d.featureId, projectId: ctx.project.id } }))) throw new Error("That feature isn't in this project.");
      after = await prisma.userStory.update({
        where: { id },
        data: {
          ...(d.asA !== undefined && { asA: d.asA }), ...(d.iWant !== undefined && { iWant: d.iWant }), ...(d.soThat !== undefined && { soThat: d.soThat }),
          ...(d.acceptanceCriteria !== undefined && { acceptanceCriteria: d.acceptanceCriteria }), ...(d.points !== undefined && { points: d.points }),
          ...(d.featureId && { featureId: d.featureId }),
        },
      });
    }
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: ENTITY[kind], entityId: id, summary: `updated ${after.code} · ${titleOf(after as never)}`, ...diff(before as never, after as never) });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Same review workflow as requirements: Draft → In review → Approved / Changes requested. */
export async function setBacklogStatus(projectKey: string, kind: BacklogKind, id: string, to: ApprovalState, comment?: string): Promise<Result> {
  try {
    const needsApprove = to === "APPROVED" || to === "CHANGES_REQUESTED";
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", needsApprove ? "APPROVE" : "EDIT");
    const item = await find(ctx, kind, id);
    const from = item.status;
    const allowed: Record<ApprovalState, ApprovalState[]> = {
      DRAFT: ["IN_REVIEW"], CHANGES_REQUESTED: ["IN_REVIEW"], IN_REVIEW: ["APPROVED", "CHANGES_REQUESTED", "DRAFT"], APPROVED: ["DRAFT"],
    };
    if (!allowed[from].includes(to)) throw new Error(`Can't move ${item.code} from ${from.toLowerCase().replace("_", " ")} to ${to.toLowerCase().replace("_", " ")}.`);
    if (to === "CHANGES_REQUESTED" && !comment?.trim()) throw new Error("Say what needs to change.");
    const model = kind === "EPIC" ? prisma.epic : kind === "FEATURE" ? prisma.feature : prisma.userStory;
    await prisma.$transaction([
      (model as typeof prisma.epic).update({ where: { id }, data: { status: to } }),
      prisma.approval.create({ data: { projectId: ctx.project.id, entityType: kind as EntityType, entityId: id, fromState: from, toState: to, actorId: ctx.user.id, comment: comment?.trim() || null } }),
    ]);
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: ENTITY[kind], entityId: id, summary: `moved ${item.code} to ${to.toLowerCase().replace("_", " ")}`, before: { status: from }, after: { status: to } });
    const href = `/p/${ctx.project.key}/requirements/backlog?open=${kind}:${id}`;
    const title = `${item.code} · ${titleOf(item as never)}`;
    if (to === "IN_REVIEW") await notifyApprovers({ id: ctx.project.id, organizationId: ctx.user.organizationId }, "REQUIREMENTS", { kind: "APPROVAL_REQUESTED", title: `${LABEL[kind]} ready for review: ${title}`, href }, ctx.user.id);
    if (needsApprove && kind === "EPIC") await notifyUser((item as { ownerId: string | null }).ownerId, ctx.project.id, { kind: "STATUS_CHANGED", title: `${title} was ${to === "APPROVED" ? "approved" : "sent back"}`, href }, ctx.user.id);
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Delete a draft item. Children go with it (features of an epic, stories of a feature). */
export async function deleteBacklogItem(projectKey: string, kind: BacklogKind, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const item = await find(ctx, kind, id);
    if (item.status !== "DRAFT") throw new Error(`Only drafts can be deleted. ${item.code} is ${item.status.toLowerCase().replace("_", " ")}.`);
    const ids: { type: EntityType; id: string }[] = [{ type: kind, id }];
    if (kind === "EPIC") {
      const fs = await prisma.feature.findMany({ where: { epicId: id }, select: { id: true, stories: { select: { id: true } } } });
      fs.forEach((f) => { ids.push({ type: "FEATURE", id: f.id }); f.stories.forEach((s) => ids.push({ type: "USER_STORY", id: s.id })); });
    } else if (kind === "FEATURE") {
      (await prisma.userStory.findMany({ where: { featureId: id }, select: { id: true } })).forEach((s) => ids.push({ type: "USER_STORY", id: s.id }));
    }
    const linkWhere = { projectId: ctx.project.id, OR: ids.flatMap((x) => [{ fromType: x.type, fromId: x.id }, { toType: x.type, toId: x.id }]) };
    const del = kind === "EPIC" ? prisma.epic.delete({ where: { id } }) : kind === "FEATURE" ? prisma.feature.delete({ where: { id } }) : prisma.userStory.delete({ where: { id } });
    await prisma.$transaction([prisma.entityLink.deleteMany({ where: linkWhere }), del]);
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: ENTITY[kind], entityId: id, summary: `deleted ${item.code} · ${titleOf(item as never)}${ids.length > 1 ? ` and ${ids.length - 1} child item${ids.length > 2 ? "s" : ""}` : ""}`, before: item as unknown as Record<string, unknown> });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Link a backlog item to requirements (the link is stored from the requirement's side). */
export async function setBacklogRequirements(projectKey: string, kind: BacklogKind, id: string, requirementIds: string[]): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const item = await find(ctx, kind, id);
    const unique = [...new Set(requirementIds)];
    if ((await prisma.requirement.count({ where: { projectId: ctx.project.id, id: { in: unique } } })) !== unique.length) throw new Error("Some of those requirements aren't in this project.");
    const where = { projectId: ctx.project.id, OR: [{ fromType: "REQUIREMENT" as EntityType, toType: kind as EntityType, toId: id }, { fromType: kind as EntityType, fromId: id, toType: "REQUIREMENT" as EntityType }] };
    await prisma.$transaction([
      prisma.entityLink.deleteMany({ where }),
      prisma.entityLink.createMany({ data: unique.map((rid) => ({ projectId: ctx.project.id, fromType: "REQUIREMENT" as EntityType, fromId: rid, toType: kind as EntityType, toId: id })) }),
    ]);
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: ENTITY[kind], entityId: id, summary: `linked ${unique.length} requirement${unique.length === 1 ? "" : "s"} to ${item.code}` });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function getBacklogDetail(projectKey: string, kind: BacklogKind, id: string) {
  const ctx = await requireAccess(projectKey, "REQUIREMENTS", "VIEW");
  await find(ctx, kind, id); // 404s if it isn't in this project
  const [trace, approvals, comments] = await Promise.all([
    getTraceability(ctx.project.id, kind, id),
    prisma.approval.findMany({ where: { projectId: ctx.project.id, entityType: kind, entityId: id }, orderBy: { createdAt: "desc" } }),
    prisma.comment.findMany({ where: { projectId: ctx.project.id, entityType: kind, entityId: id }, orderBy: { createdAt: "asc" } }),
  ]);
  const userIds = [...new Set([...approvals.map((a) => a.actorId), ...comments.map((c) => c.authorId)])];
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true, image: true } });
  return {
    requirements: trace.requirements,
    screens: ctx.access.UX !== "NONE" || ctx.access.FRONTEND !== "NONE" ? trace.screens : [],
    approvals: approvals.map((a) => ({ id: a.id, toState: a.toState, actorId: a.actorId, comment: a.comment, createdAt: a.createdAt })),
    comments: comments.map((c) => ({ id: c.id, authorId: c.authorId, body: c.body, createdAt: c.createdAt })),
    users,
  };
}
export type BacklogDetail = Awaited<ReturnType<typeof getBacklogDetail>>;
