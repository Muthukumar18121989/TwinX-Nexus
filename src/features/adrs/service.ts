import "server-only";
import type { ApprovalState } from "@prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { notifyTechApprovers, notifyUser } from "@/server/notify";
import type { ProjectContext } from "@/server/rbac/access";
import { atLeast } from "@/server/rbac/modules";
import { canApproveTech } from "@/server/rbac/tech";

export type AdrTransition = "submit" | "withdraw" | "approve" | "changes";
const RULES: Record<AdrTransition, { from: ApprovalState[]; to: ApprovalState; verb: string }> = {
  submit: { from: ["DRAFT", "CHANGES_REQUESTED"], to: "IN_REVIEW", verb: "submitted" },
  withdraw: { from: ["IN_REVIEW"], to: "DRAFT", verb: "withdrew" },
  approve: { from: ["IN_REVIEW"], to: "APPROVED", verb: "approved" },
  changes: { from: ["IN_REVIEW"], to: "CHANGES_REQUESTED", verb: "requested changes on" },
};

/** The one place a decision changes status. An approved decision is final: it can only be replaced by a newer one. */
export async function transitionAdr(ctx: ProjectContext, id: string, action: AdrTransition, comment?: string) {
  const reviewer = action === "approve" || action === "changes";
  if (reviewer ? !canApproveTech(ctx) : !atLeast(ctx.access.ARCHITECTURE, "EDIT")) throw new Error(reviewer ? "Only the architect can do that." : "You can't edit decisions.");
  const note = comment?.trim() || null;
  if (action === "changes" && !note) throw new Error("Say what needs to change.");
  const a = await prisma.adr.findFirst({ where: { id, projectId: ctx.project.id } });
  if (!a) throw new Error("That decision isn't in this project.");
  const rule = RULES[action];
  if (!rule.from.includes(a.status)) throw new Error(`${a.code} has already moved on. Refresh to see its current status.`);
  if (action === "submit" && (!a.context.trim() || !a.decision.trim())) throw new Error("Fill in the context and the decision before submitting it.");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.adr.updateMany({ where: { id, status: a.status, updatedAt: a.updatedAt }, data: { status: rule.to, ...(action === "approve" && { decidedAt: new Date() }) } });
    if (!count) throw new Error(`Someone else just changed ${a.code}. Refresh and try again.`);
    await tx.approval.create({ data: { projectId: ctx.project.id, entityType: "ADR", entityId: id, fromState: a.status, toState: rule.to, actorId: ctx.user.id, comment: note } });
  });
  const label = `${a.code} · ${a.title}`;
  const href = `/p/${ctx.project.key}/architecture?open=${id}`;
  await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: action === "approve" ? "APPROVE" : "UPDATE", entityType: "Adr", entityId: id, summary: `${rule.verb} ${label}${action === "changes" ? `: “${note!.slice(0, 200)}”` : ""}`, before: { status: a.status }, after: { status: rule.to } });
  if (action === "submit") await notifyTechApprovers(ctx.project, { kind: "APPROVAL_REQUESTED", title: `${label} is waiting for sign-off`, href }, ctx.user.id);
  if (action === "approve") await notifyUser(a.authorId, ctx.project.id, { kind: "STATUS_CHANGED", title: `${label} was approved`, href }, ctx.user.id);
  if (action === "changes") await notifyUser(a.authorId, ctx.project.id, { kind: "STATUS_CHANGED", title: `Changes requested on ${label}`, href }, ctx.user.id);
}
