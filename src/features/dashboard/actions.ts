"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit } from "@/server/audit";
import { transitionRequirement } from "@/features/requirements/service";
import { transitionAdr } from "@/features/adrs/service";
import { transitionContract } from "@/features/apis/service";
import { transitionScreen } from "@/features/screens/service";

type Result = { ok: true } | { ok: false; error: string };
type Kind = "requirement" | "design" | "release" | "adr" | "contract";
type Decision = "approve" | "changes";

/** Approve or send back an item from the dashboard. Checks Approve level on the item's module. */
export async function decideApproval(projectKey: string, kind: Kind, id: string, decision: Decision, comment?: string): Promise<Result> {
  try {
    if (kind === "requirement") {
      // Same workflow as the requirements register: locks, stores a revision, notifies the owner.
      const ctx = await requireAccess(projectKey, "REQUIREMENTS", "APPROVE");
      await transitionRequirement(ctx, id, decision === "approve" ? "approve" : "changes", comment ?? (decision === "changes" ? "Sent back from the dashboard" : undefined));
    } else if (kind === "design") {
      const ctx = await requireAccess(projectKey, "UX", "APPROVE");
      // Same workflow as the screen page: snapshots the approved spec and notifies the designer.
      await transitionScreen(ctx, id, decision === "approve" ? "approve" : "changes", comment ?? (decision === "changes" ? "Sent back from the dashboard" : undefined));
    } else if (kind === "adr" || kind === "contract") {
      // The architect can sign these off with Edit, so the services check the level themselves.
      const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
      const note = comment ?? (decision === "changes" ? "Sent back from the dashboard" : undefined);
      await (kind === "adr" ? transitionAdr : transitionContract)(ctx, id, decision, note);
    } else {
      const ctx = await requireAccess(projectKey, "DEPLOYMENTS", "APPROVE");
      const rel = await prisma.release.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
      const key = ctx.role ?? "HEAD";
      const signOffs = { ...((rel.signOffs ?? {}) as Record<string, unknown>) };
      if (decision === "approve") signOffs[key] = { userId: ctx.user.id, at: new Date().toISOString() };
      else delete signOffs[key];
      await prisma.release.update({ where: { id }, data: { signOffs: signOffs as object } });
      await prisma.approval.create({ data: { projectId: ctx.project.id, entityType: "RELEASE", entityId: id, fromState: "IN_REVIEW", toState: decision === "approve" ? "APPROVED" : "CHANGES_REQUESTED", actorId: ctx.user.id, comment } });
      await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: decision === "approve" ? "APPROVE" : "UPDATE", entityType: "Release", entityId: id, summary: `${decision === "approve" ? "signed off" : "held"} release ${rel.version}` });
    }
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
  }
}
