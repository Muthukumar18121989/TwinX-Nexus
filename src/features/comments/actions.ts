"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { EntityType, Module } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit } from "@/server/audit";

const MODULE_OF: Partial<Record<EntityType, Module>> = {
  REQUIREMENT: "REQUIREMENTS", DOCUMENT: "REQUIREMENTS", EPIC: "REQUIREMENTS", FEATURE: "REQUIREMENTS", USER_STORY: "REQUIREMENTS",
  SCREEN: "UX", USER_FLOW: "UX", API: "BACKEND", SERVICE: "BACKEND", ADR: "ARCHITECTURE",
};
const AUDIT_NAME: Partial<Record<EntityType, string>> = { SCREEN: "Screen", API: "Api", SERVICE: "Service", ADR: "Adr" };

const SUBPATH: Partial<Record<EntityType, string>> = { DOCUMENT: "/documents", EPIC: "/backlog", FEATURE: "/backlog", USER_STORY: "/backlog" };

/** Where a mention notification points. */
async function hrefFor(projectId: string, projectKey: string, entityType: EntityType, entityId: string) {
  if (entityType === "API") return `/p/${projectKey}/backend?open=${entityId}`;
  if (entityType === "SERVICE") return `/p/${projectKey}/backend/services?open=${entityId}`;
  if (entityType === "ADR") return `/p/${projectKey}/architecture?open=${entityId}`;
  if (entityType === "USER_FLOW") return `/p/${projectKey}/ux/flows/${entityId}`;
  if (entityType === "SCREEN") return `/p/${projectKey}/ux/screens/${(await prisma.screen.findFirstOrThrow({ where: { id: entityId, projectId }, select: { code: true } })).code}`;
  return `/p/${projectKey}/requirements${SUBPATH[entityType] ?? ""}?open=${SUBPATH[entityType] === "/backlog" ? `${entityType}:` : ""}${entityId}`;
}

const schema = z.object({ body: z.string().trim().min(1, "Write something first").max(5000) });

/** Anyone who can view a record can comment on it. @mentions of project members notify them. */
export async function addComment(projectKey: string, entityType: EntityType, entityId: string, body: string) {
  try {
    const mod = MODULE_OF[entityType];
    if (!mod) throw new Error("Comments aren't available here yet.");
    const ctx = await requireAccess(projectKey, mod, "VIEW");
    const { body: text } = schema.parse({ body });
    const comment = await prisma.comment.create({ data: { projectId: ctx.project.id, entityType, entityId, authorId: ctx.user.id, body: text, mentions: [] } });
    const handles = [...text.matchAll(/@([\w.-]+@[\w.-]+|[\w.-]+)/g)].map((m) => m[1].toLowerCase());
    if (handles.length) {
      const href = await hrefFor(ctx.project.id, ctx.project.key, entityType, entityId);
      const members = await prisma.projectMember.findMany({ where: { projectId: ctx.project.id }, include: { user: { select: { id: true, email: true, name: true } } } });
      const hit = members.filter((m) => handles.some((h) => m.user.email.toLowerCase() === h || m.user.email.toLowerCase().startsWith(h + "@") || m.user.name?.toLowerCase().split(" ")[0] === h)).map((m) => m.user.id).filter((u) => u !== ctx.user.id);
      if (hit.length) {
        await prisma.comment.update({ where: { id: comment.id }, data: { mentions: hit } });
        await prisma.notification.createMany({
          data: hit.map((userId) => ({ userId, projectId: ctx.project.id, kind: "MENTION", title: `${ctx.user.name ?? ctx.user.email} mentioned you in a comment`, href })),
        });
      }
    }
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "CREATE", entityType: "Comment", entityId: comment.id, summary: `commented: “${text.slice(0, 80)}${text.length > 80 ? "…" : ""}”` });
    revalidatePath(`/p/${ctx.project.key}/${mod.toLowerCase()}`, "layout");
    return { ok: true as const, data: { id: comment.id, createdAt: comment.createdAt } };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Something went wrong." };
  }
}

/** Comments and activity for a record's drawer, loaded when it opens. */
export async function getThread(projectKey: string, entityType: EntityType, entityId: string) {
  const mod = MODULE_OF[entityType], name = AUDIT_NAME[entityType];
  if (!mod || !name) throw new Error("Not available.");
  const ctx = await requireAccess(projectKey, mod, "VIEW");
  const p = ctx.project.id;
  const [comments, activity] = await Promise.all([
    prisma.comment.findMany({ where: { projectId: p, entityType, entityId }, orderBy: { createdAt: "asc" }, select: { id: true, authorId: true, body: true, createdAt: true } }),
    prisma.auditLog.findMany({ where: { projectId: p, entityType: name, entityId }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, actorId: true, summary: true, createdAt: true } }),
  ]);
  const users = await prisma.user.findMany({ where: { id: { in: [...comments.map((c) => c.authorId), ...activity.map((a) => a.actorId)] } }, select: { id: true, name: true, email: true, image: true } });
  return { comments, activity, users, me: { id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, image: null } };
}
