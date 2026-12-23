"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { EntityType, Priority, RequirementType } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAccess, type ProjectContext } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { nextCode } from "@/server/codes";
import { richTextToPlain } from "@/lib/rich-text";
import { getTraceability, transitionRequirement, type ReqTransition } from "./service";

export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input" };
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
}

const TYPES = ["FUNCTIONAL", "NON_FUNCTIONAL", "BUSINESS_RULE"] as const;
const PRIORITIES = ["MUST", "SHOULD", "COULD", "WONT"] as const;

const fields = z.object({
  title: z.string().trim().min(3, "Give it a title of at least 3 characters").max(200),
  type: z.enum(TYPES),
  priority: z.enum(PRIORITIES),
  ownerId: z.string().nullable().optional(),
  sourceDocumentId: z.string().nullable().optional(),
  description: z.unknown().optional(),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(500)).max(30).optional(),
});

async function checkRefs(ctx: ProjectContext, ownerId?: string | null, docId?: string | null) {
  if (ownerId) {
    const ok = (await prisma.projectMember.count({ where: { projectId: ctx.project.id, userId: ownerId } })) > 0 ||
      (await prisma.user.count({ where: { id: ownerId, organizationId: ctx.user.organizationId, OR: [{ isAdmin: true }, { isProjectHead: true }] } })) > 0;
    if (!ok) throw new Error("The owner must be a member of this project.");
  }
  if (docId && !(await prisma.document.count({ where: { id: docId, projectId: ctx.project.id } }))) throw new Error("That source document isn't in this project.");
}

const refresh = (key: string) => {
  revalidatePath(`/p/${key}/requirements`, "layout");
  revalidatePath("/dashboard");
};

export async function createRequirement(projectKey: string, input: z.input<typeof fields>): Promise<Result<{ id: string; code: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const d = fields.parse(input);
    await checkRefs(ctx, d.ownerId, d.sourceDocumentId);
    const req = await prisma.$transaction(async (tx) => {
      const code = await nextCode(ctx.project.id, ctx.project.key, "REQ", tx);
      return tx.requirement.create({
        data: {
          projectId: ctx.project.id, code, title: d.title, type: d.type as RequirementType, priority: d.priority as Priority,
          ownerId: d.ownerId ?? ctx.user.id, sourceDocumentId: d.sourceDocumentId ?? null,
          description: (d.description ?? undefined) as object | undefined, descriptionText: d.description ? richTextToPlain(d.description) : null,
          acceptanceCriteria: d.acceptanceCriteria ?? [],
        },
      });
    });
    if (d.sourceDocumentId)
      await prisma.entityLink.create({ data: { projectId: ctx.project.id, fromType: "REQUIREMENT", fromId: req.id, toType: "DOCUMENT", toId: d.sourceDocumentId } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "CREATE", entityType: "Requirement", entityId: req.id, summary: `added ${req.code} · ${req.title}`, after: { title: req.title, type: req.type, priority: req.priority } });
    refresh(ctx.project.key);
    return { ok: true, data: { id: req.id, code: req.code } };
  } catch (e) {
    return fail(e);
  }
}

/** Content edits are allowed only while a requirement is a draft or sent back; owner can change any time. */
export async function updateRequirement(projectKey: string, id: string, patch: Partial<z.input<typeof fields>>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const d = fields.partial().parse(patch);
    const before = await prisma.requirement.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    const contentKeys = Object.keys(d).filter((k) => k !== "ownerId");
    if (contentKeys.length && !["DRAFT", "CHANGES_REQUESTED"].includes(before.status))
      throw new Error(before.status === "APPROVED" ? `${before.code} is approved and locked. Start a new version to change it.` : `${before.code} is in review. Withdraw it to make changes.`);
    await checkRefs(ctx, d.ownerId, d.sourceDocumentId);
    const after = await prisma.requirement.update({
      where: { id },
      data: {
        ...(d.title !== undefined && { title: d.title }),
        ...(d.type !== undefined && { type: d.type as RequirementType }),
        ...(d.priority !== undefined && { priority: d.priority as Priority }),
        ...(d.ownerId !== undefined && { ownerId: d.ownerId }),
        ...(d.sourceDocumentId !== undefined && { sourceDocumentId: d.sourceDocumentId }),
        ...(d.description !== undefined && { description: d.description as object, descriptionText: richTextToPlain(d.description) }),
        ...(d.acceptanceCriteria !== undefined && { acceptanceCriteria: d.acceptanceCriteria }),
      },
    });
    // Rich-text JSON is noisy in the audit log; a plain-text excerpt is added below instead.
    const strip = ({ description: _x, descriptionText: _y, ...rest }: typeof before) => rest; // eslint-disable-line @typescript-eslint/no-unused-vars
    const bRest = strip(before);
    const aRest = strip(after);
    const changes = diff(bRest as unknown as Record<string, unknown>, aRest as unknown as Record<string, unknown>);
    if (d.description !== undefined && before.descriptionText !== after.descriptionText) {
      (changes.before as Record<string, unknown>).description = before.descriptionText?.slice(0, 300) ?? "";
      (changes.after as Record<string, unknown>).description = after.descriptionText?.slice(0, 300) ?? "";
    }
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Requirement", entityId: id, summary: `updated ${after.code} · ${after.title}`, ...changes });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function changeRequirementState(projectKey: string, id: string, action: ReqTransition, comment?: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", action === "approve" || action === "changes" ? "APPROVE" : "EDIT");
    await transitionRequirement(ctx, id, action, comment);
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function bulkRequirements(projectKey: string, ids: string[], op: { kind: "submit" } | { kind: "owner"; ownerId: string } | { kind: "delete" }): Promise<Result<{ done: number; skipped: string[] }>> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const reqs = await prisma.requirement.findMany({ where: { projectId: ctx.project.id, id: { in: ids } } });
    let done = 0;
    const skipped: string[] = [];
    for (const r of reqs) {
      try {
        if (op.kind === "submit") await transitionRequirement(ctx, r.id, "submit");
        else if (op.kind === "owner") {
          await checkRefs(ctx, op.ownerId);
          await prisma.requirement.update({ where: { id: r.id }, data: { ownerId: op.ownerId } });
          await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Requirement", entityId: r.id, summary: `reassigned ${r.code}`, before: { ownerId: r.ownerId }, after: { ownerId: op.ownerId } });
        } else {
          if (r.status !== "DRAFT") throw new Error("only drafts can be deleted");
          await prisma.$transaction([
            prisma.entityLink.deleteMany({ where: { projectId: ctx.project.id, OR: [{ fromType: "REQUIREMENT", fromId: r.id }, { toType: "REQUIREMENT", toId: r.id }] } }),
            prisma.requirement.delete({ where: { id: r.id } }),
          ]);
          await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "Requirement", entityId: r.id, summary: `deleted ${r.code} · ${r.title}`, before: { title: r.title, status: r.status } });
        }
        done++;
      } catch {
        skipped.push(r.code);
      }
    }
    refresh(ctx.project.key);
    return { ok: true, data: { done, skipped } };
  } catch (e) {
    return fail(e);
  }
}

const LINKABLE: EntityType[] = ["EPIC", "FEATURE", "USER_STORY", "SCREEN", "DOCUMENT", "TASK", "TEST_CASE", "RELEASE"];

/** Replace the set of links from a requirement to one kind of record. Allowed on approved requirements too. */
export async function setRequirementLinks(projectKey: string, id: string, toType: EntityType, toIds: string[]): Promise<Result> {
  try {
    if (!LINKABLE.includes(toType)) throw new Error("Can't link that.");
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const req = await prisma.requirement.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    const model = { EPIC: prisma.epic, FEATURE: prisma.feature, USER_STORY: prisma.userStory, SCREEN: prisma.screen, DOCUMENT: prisma.document, TASK: prisma.task, TEST_CASE: prisma.testCase, RELEASE: prisma.release }[toType as "EPIC"] as unknown as { count: (a: object) => Promise<number> };
    const unique = [...new Set(toIds)];
    if ((await model.count({ where: { projectId: ctx.project.id, id: { in: unique } } })) !== unique.length) throw new Error("Some of those records aren't in this project.");
    const where = { projectId: ctx.project.id, OR: [{ fromType: "REQUIREMENT" as EntityType, fromId: id, toType }, { toType: "REQUIREMENT" as EntityType, toId: id, fromType: toType }] };
    const existing = await prisma.entityLink.findMany({ where });
    const current = existing.map((l) => (l.fromId === id ? l.toId : l.fromId));
    await prisma.$transaction([
      prisma.entityLink.deleteMany({ where }),
      prisma.entityLink.createMany({ data: unique.map((toId) => ({ projectId: ctx.project.id, fromType: "REQUIREMENT" as EntityType, fromId: id, toType, toId })) }),
    ]);
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Requirement", entityId: id, summary: `updated ${toType.toLowerCase().replace("_", " ")} links on ${req.code}`, before: { [toType]: current.length }, after: { [toType]: unique.length } });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Everything the detail drawer shows. */
export async function getRequirementDetail(projectKey: string, id: string) {
  const ctx = await requireAccess(projectKey, "REQUIREMENTS", "VIEW");
  const req = await prisma.requirement.findFirstOrThrow({
    where: { id, projectId: ctx.project.id },
    include: { sourceDocument: { select: { id: true, title: true } }, revisions: { orderBy: { version: "desc" } } },
  });
  const [rawTrace, approvals, comments] = await Promise.all([
    getTraceability(ctx.project.id, "REQUIREMENT", id),
    prisma.approval.findMany({ where: { projectId: ctx.project.id, entityType: "REQUIREMENT", entityId: id }, orderBy: { createdAt: "desc" } }),
    prisma.comment.findMany({ where: { projectId: ctx.project.id, entityType: "REQUIREMENT", entityId: id }, orderBy: { createdAt: "asc" } }),
  ]);
  // Never show records from modules this user can't view.
  const view = (m: keyof typeof ctx.access) => ctx.access[m] !== "NONE";
  const trace = {
    ...rawTrace,
    screens: view("UX") || view("FRONTEND") ? rawTrace.screens : [],
    tasks: view("SPRINTS") ? rawTrace.tasks : [],
    tests: view("TESTING") ? rawTrace.tests : [],
    releases: view("DEPLOYMENTS") ? rawTrace.releases : [],
  };
  const userIds = [...new Set([...approvals.map((a) => a.actorId), ...comments.map((c) => c.authorId), ...req.revisions.map((r) => r.approvedById)])];
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true, image: true } });
  return {
    id: req.id, code: req.code, title: req.title, description: req.description, status: req.status, version: req.version,
    type: req.type as string, priority: req.priority as string, ownerId: req.ownerId, createdAt: req.createdAt, updatedAt: req.updatedAt,
    acceptanceCriteria: (req.acceptanceCriteria as string[] | null) ?? [], lockedAt: req.lockedAt, sourceDocument: req.sourceDocument,
    revisions: req.revisions.map((r) => ({ version: r.version, approvedAt: r.approvedAt, approvedById: r.approvedById, snapshot: r.snapshot as { title: string; descriptionText: string | null; acceptanceCriteria: string[] } })),
    trace,
    canOpenScreens: view("UX"),
    approvals: approvals.map((a) => ({ id: a.id, fromState: a.fromState, toState: a.toState, actorId: a.actorId, comment: a.comment, createdAt: a.createdAt })),
    comments: comments.map((c) => ({ id: c.id, authorId: c.authorId, body: c.body, createdAt: c.createdAt })),
    users,
  };
}
export type RequirementDetail = Awaited<ReturnType<typeof getRequirementDetail>>;

/** Options for the link pickers (only modules the user can view are listed). */
export async function getLinkOptions(projectKey: string) {
  const ctx = await requireAccess(projectKey, "REQUIREMENTS", "VIEW");
  const p = ctx.project.id;
  const view = (m: keyof typeof ctx.access) => ctx.access[m] !== "NONE";
  const [epics, features, stories, screens, docs, tasks, tests, releases] = await Promise.all([
    prisma.epic.findMany({ where: { projectId: p }, select: { id: true, code: true, title: true }, orderBy: { code: "asc" } }),
    prisma.feature.findMany({ where: { projectId: p }, select: { id: true, code: true, title: true }, orderBy: { code: "asc" } }),
    prisma.userStory.findMany({ where: { projectId: p }, select: { id: true, code: true, iWant: true }, orderBy: { code: "asc" } }),
    view("UX") ? prisma.screen.findMany({ where: { projectId: p }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }) : [],
    prisma.document.findMany({ where: { projectId: p }, select: { id: true, title: true }, orderBy: { title: "asc" } }),
    view("SPRINTS") ? prisma.task.findMany({ where: { projectId: p }, select: { id: true, code: true, title: true }, orderBy: { code: "asc" } }) : [],
    view("TESTING") ? prisma.testCase.findMany({ where: { projectId: p }, select: { id: true, code: true, title: true }, orderBy: { code: "asc" } }) : [],
    view("DEPLOYMENTS") ? prisma.release.findMany({ where: { projectId: p }, select: { id: true, version: true }, orderBy: { version: "desc" } }) : [],
  ]);
  return {
    EPIC: epics.map((e) => ({ id: e.id, label: `${e.code} · ${e.title}` })),
    FEATURE: features.map((e) => ({ id: e.id, label: `${e.code} · ${e.title}` })),
    USER_STORY: stories.map((e) => ({ id: e.id, label: `${e.code} · ${e.iWant}` })),
    SCREEN: screens.map((e) => ({ id: e.id, label: `${e.code} · ${e.name}` })),
    DOCUMENT: docs.map((e) => ({ id: e.id, label: e.title })),
    TASK: tasks.map((e) => ({ id: e.id, label: `${e.code} · ${e.title}` })),
    TEST_CASE: tests.map((e) => ({ id: e.id, label: `${e.code} · ${e.title}` })),
    RELEASE: releases.map((e) => ({ id: e.id, label: e.version })),
  };
}
export type LinkOptions = Awaited<ReturnType<typeof getLinkOptions>>;
