"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit } from "@/server/audit";

type Result = { ok: true } | { ok: false; error: string };
type Kind = "requirement" | "design" | "release";
type Decision = "approve" | "changes";

/** Approve or send back an item from the dashboard. Checks Approve level on the item's module. */
export async function decideApproval(projectKey: string, kind: Kind, id: string, decision: Decision, comment?: string): Promise<Result> {
  try {
    if (kind === "requirement") {
      const ctx = await requireAccess(projectKey, "REQUIREMENTS", "APPROVE");
      const req = await prisma.requirement.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
      if (req.status !== "IN_REVIEW") throw new Error("This requirement is no longer in review.");
      const toState = decision === "approve" ? "APPROVED" : "CHANGES_REQUESTED";
      await prisma.$transaction([
        prisma.requirement.update({
          where: { id },
          data: decision === "approve" ? { status: toState, lockedAt: new Date(), snapshot: { title: req.title, description: req.description ?? null, version: req.version } } : { status: toState },
        }),
        prisma.approval.create({ data: { projectId: ctx.project.id, entityType: "REQUIREMENT", entityId: id, fromState: "IN_REVIEW", toState, actorId: ctx.user.id, comment } }),
      ]);
      await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: decision === "approve" ? "APPROVE" : "UPDATE", entityType: "Requirement", entityId: id, summary: `${decision === "approve" ? "approved" : "requested changes on"} ${req.code} · ${req.title}` });
    } else if (kind === "design") {
      const ctx = await requireAccess(projectKey, "UX", "APPROVE");
      const screen = await prisma.screen.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
      if (screen.designStatus !== "IN_REVIEW") throw new Error("This design is no longer in review.");
      await prisma.$transaction([
        prisma.screen.update({ where: { id }, data: { designStatus: decision === "approve" ? "APPROVED" : "IN_DESIGN" } }),
        prisma.approval.create({ data: { projectId: ctx.project.id, entityType: "SCREEN", entityId: id, fromState: "IN_REVIEW", toState: decision === "approve" ? "APPROVED" : "CHANGES_REQUESTED", actorId: ctx.user.id, comment } }),
      ]);
      await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: decision === "approve" ? "APPROVE" : "UPDATE", entityType: "Screen", entityId: id, summary: `${decision === "approve" ? "approved the design for" : "sent back the design for"} ${screen.name}` });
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
