import "server-only";
import type { ApprovalState } from "@prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { notifyTechApprovers, notifyUser } from "@/server/notify";
import type { ProjectContext } from "@/server/rbac/access";
import { atLeast } from "@/server/rbac/modules";
import { canApproveTech } from "@/server/rbac/tech";

export type ContractTransition = "submit" | "withdraw" | "approve" | "changes";
const RULES: Record<ContractTransition, { from: ApprovalState[]; to: ApprovalState; verb: string }> = {
  submit: { from: ["DRAFT", "CHANGES_REQUESTED"], to: "IN_REVIEW", verb: "sent the contract for review:" },
  withdraw: { from: ["IN_REVIEW"], to: "DRAFT", verb: "withdrew the contract from review:" },
  approve: { from: ["IN_REVIEW"], to: "APPROVED", verb: "approved the contract for" },
  changes: { from: ["IN_REVIEW"], to: "CHANGES_REQUESTED", verb: "asked for contract changes on" },
};

/** The architect's review of an API contract. Editing the contract afterwards puts it back to draft (see contractReset). */
export async function transitionContract(ctx: ProjectContext, id: string, action: ContractTransition, comment?: string) {
  const reviewer = action === "approve" || action === "changes";
  if (reviewer ? !canApproveTech(ctx) || !atLeast(ctx.access.BACKEND, "VIEW") : !atLeast(ctx.access.BACKEND, "EDIT")) throw new Error(reviewer ? "Only the architect can do that." : "You can't edit APIs.");
  const note = comment?.trim() || null;
  if (action === "changes" && !note) throw new Error("Say what needs to change.");
  const a = await prisma.api.findFirst({ where: { id, projectId: ctx.project.id } });
  if (!a) throw new Error("That API isn't in this project.");
  const rule = RULES[action];
  if (!rule.from.includes(a.contractStatus)) throw new Error(`${a.code} has already moved on. Refresh to see its current status.`);
  if (action === "submit" && a.requestSchema === null && a.responseSchema === null) throw new Error(`Describe the request or the response of ${a.code} first, so there's something to review.`);
  await prisma.$transaction(async (tx) => {
    // updatedAt too: the reviewer approves the contract they read, not one edited a moment ago.
    const { count } = await tx.api.updateMany({ where: { id, contractStatus: a.contractStatus, updatedAt: a.updatedAt }, data: { contractStatus: rule.to } });
    if (!count) throw new Error(`Someone else just changed ${a.code}. Refresh and try again.`);
    await tx.approval.create({ data: { projectId: ctx.project.id, entityType: "API", entityId: id, fromState: a.contractStatus, toState: rule.to, actorId: ctx.user.id, comment: note } });
  });
  const label = `${a.code} · ${a.method} ${a.path}`;
  const href = `/p/${ctx.project.key}/backend?open=${id}`;
  await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: action === "approve" ? "APPROVE" : "UPDATE", entityType: "Api", entityId: id, summary: `${rule.verb} ${label}${action === "changes" ? `: “${note!.slice(0, 200)}”` : ""}`, before: { contractStatus: a.contractStatus }, after: { contractStatus: rule.to } });
  if (action === "submit") await notifyTechApprovers(ctx.project, { kind: "APPROVAL_REQUESTED", title: `${label} contract is ready for review`, href }, ctx.user.id);
  if (action === "approve") await notifyUser(a.ownerId, ctx.project.id, { kind: "STATUS_CHANGED", title: `${label} contract was approved`, href }, ctx.user.id);
  if (action === "changes") await notifyUser(a.ownerId, ctx.project.id, { kind: "STATUS_CHANGED", title: `Contract changes requested on ${label}`, href }, ctx.user.id);
}

/** A reviewed contract that changes needs reviewing again. */
export const contractReset = (status: ApprovalState) => (status === "APPROVED" || status === "IN_REVIEW" ? { contractStatus: "DRAFT" as const } : {});
