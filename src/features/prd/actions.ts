"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ApprovalState } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit } from "@/server/audit";
import { notifyApprovers, notifyUser } from "@/server/notify";
import { richTextToPlain } from "@/lib/rich-text";
import { TEMPLATES } from "./templates";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } =>
  e instanceof z.ZodError ? { ok: false, error: e.issues[0]?.message ?? "Invalid input" } : { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };

export async function createPrd(projectKey: string, title: string, template: string): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const t = z.string().trim().min(3, "Give it a title of at least 3 characters").max(200).parse(title);
    const tpl = TEMPLATES[template] ? template : "BLANK";
    const content = TEMPLATES[tpl].content();
    const prd = await prisma.prdDoc.create({ data: { projectId: ctx.project.id, title: t, template: tpl === "BLANK" ? "PRD" : tpl, content: content as object, contentText: richTextToPlain(content), authorId: ctx.user.id, updatedById: ctx.user.id } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "CREATE", entityType: "PrdDoc", entityId: prd.id, summary: `created ${TEMPLATES[tpl].label.split(" (")[0]} “${t}”` });
    revalidatePath(`/p/${ctx.project.key}/requirements/prd`);
    return { ok: true, data: { id: prd.id } };
  } catch (e) { return fail(e); }
}

/** Autosave. Approved documents are read-only until reopened. Audit is written at most once per 10 minutes per author to keep the log readable. */
export async function savePrd(projectKey: string, id: string, patch: { title?: string; content?: unknown }): Promise<Result<{ savedAt: Date }>> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const before = await prisma.prdDoc.findFirstOrThrow({ where: { id, projectId: ctx.project.id }, select: { id: true, title: true, status: true, contentText: true, updatedAt: true, updatedById: true } });
    if (before.status === "APPROVED" || before.status === "IN_REVIEW") throw new Error(before.status === "APPROVED" ? "This document is approved. Reopen it to edit." : "This document is in review. Withdraw it to edit.");
    const title = patch.title !== undefined ? z.string().trim().min(3, "Give it a title of at least 3 characters").max(200).parse(patch.title) : undefined;
    const contentText = patch.content !== undefined ? richTextToPlain(patch.content) : undefined;
    if (contentText !== undefined && contentText.length > 500_000) throw new Error("This document is too long to save.");
    const after = await prisma.prdDoc.update({
      where: { id },
      data: { ...(title !== undefined && { title }), ...(patch.content !== undefined && { content: patch.content as object, contentText }), updatedById: ctx.user.id },
      select: { updatedAt: true, title: true, contentText: true },
    });
    const quiet = before.updatedById === ctx.user.id && Date.now() - before.updatedAt.getTime() < 10 * 60_000;
    if (!quiet) await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "PrdDoc", entityId: id, summary: `edited “${after.title}”`, before: { title: before.title, excerpt: before.contentText?.slice(0, 200) ?? "" }, after: { title: after.title, excerpt: after.contentText?.slice(0, 200) ?? "" } });
    revalidatePath(`/p/${ctx.project.key}/requirements/prd`);
    return { ok: true, data: { savedAt: after.updatedAt } };
  } catch (e) { return fail(e); }
}

export async function setPrdStatus(projectKey: string, id: string, to: ApprovalState, comment?: string): Promise<Result> {
  try {
    const needsApprove = to === "APPROVED" || to === "CHANGES_REQUESTED";
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", needsApprove ? "APPROVE" : "EDIT");
    const prd = await prisma.prdDoc.findFirstOrThrow({ where: { id, projectId: ctx.project.id }, select: { id: true, title: true, status: true, authorId: true } });
    const allowed: Record<ApprovalState, ApprovalState[]> = { DRAFT: ["IN_REVIEW"], CHANGES_REQUESTED: ["IN_REVIEW"], IN_REVIEW: ["APPROVED", "CHANGES_REQUESTED", "DRAFT"], APPROVED: ["DRAFT"] };
    if (!allowed[prd.status].includes(to)) throw new Error("That change isn't allowed from the current status.");
    if (to === "CHANGES_REQUESTED" && !comment?.trim()) throw new Error("Say what needs to change.");
    await prisma.prdDoc.update({ where: { id }, data: { status: to } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "PrdDoc", entityId: id, summary: `moved “${prd.title}” to ${to.toLowerCase().replace("_", " ")}${comment ? `: ${comment.trim().slice(0, 200)}` : ""}`, before: { status: prd.status }, after: { status: to } });
    const href = `/p/${ctx.project.key}/requirements/prd/${id}`;
    if (to === "IN_REVIEW") await notifyApprovers({ id: ctx.project.id, organizationId: ctx.user.organizationId }, "REQUIREMENTS", { kind: "APPROVAL_REQUESTED", title: `Document ready for review: ${prd.title}`, href }, ctx.user.id);
    if (needsApprove) await notifyUser(prd.authorId, ctx.project.id, { kind: "STATUS_CHANGED", title: `“${prd.title}” was ${to === "APPROVED" ? "approved" : "sent back"}${comment ? `: ${comment.trim().slice(0, 120)}` : ""}`, href }, ctx.user.id);
    revalidatePath(`/p/${ctx.project.key}/requirements/prd`, "layout");
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deletePrd(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const prd = await prisma.prdDoc.findFirstOrThrow({ where: { id, projectId: ctx.project.id }, select: { title: true, status: true } });
    if (prd.status !== "DRAFT") throw new Error("Only drafts can be deleted.");
    await prisma.prdDoc.delete({ where: { id } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "PrdDoc", entityId: id, summary: `deleted “${prd.title}”` });
    revalidatePath(`/p/${ctx.project.key}/requirements/prd`);
    return { ok: true };
  } catch (e) { return fail(e); }
}
