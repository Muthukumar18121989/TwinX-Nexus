import "server-only";
import type { Module } from "@prisma/client";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { canApproveTech } from "@/server/rbac/tech";
import { getMatrix } from "@/server/rbac/access";

/** In-app notification for everyone who can approve in a module of a project (members + project heads). */
export async function notifyApprovers(
  project: { id: string; organizationId: string },
  module: Module,
  n: { kind: string; title: string; href: string },
  exceptUserId?: string,
) {
  const [members, heads, matrix] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId: project.id, user: { isActive: true } }, select: { userId: true, role: true } }),
    prisma.user.findMany({ where: { organizationId: project.organizationId, isProjectHead: true, isActive: true }, select: { id: true } }),
    getMatrix(project.organizationId, project.id),
  ]);
  const ids = new Set([...members.filter((m) => atLeast(matrix[m.role][module], "APPROVE")).map((m) => m.userId), ...heads.map((h) => h.id)]);
  if (exceptUserId) ids.delete(exceptUserId);
  if (ids.size) await prisma.notification.createMany({ data: [...ids].map((userId) => ({ userId, projectId: project.id, ...n })) });
}

/** In-app notification for everyone who signs off technical items: architects, other Architecture approvers and project heads. */
export async function notifyTechApprovers(project: { id: string; organizationId: string }, n: { kind: string; title: string; href: string }, exceptUserId?: string) {
  const [members, heads, matrix] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId: project.id, user: { isActive: true } }, select: { userId: true, role: true } }),
    prisma.user.findMany({ where: { organizationId: project.organizationId, isProjectHead: true, isActive: true }, select: { id: true } }),
    getMatrix(project.organizationId, project.id),
  ]);
  const ids = new Set([...members.filter((m) => canApproveTech({ role: m.role, access: matrix[m.role] })).map((m) => m.userId), ...heads.map((h) => h.id)]);
  if (exceptUserId) ids.delete(exceptUserId);
  if (ids.size) await prisma.notification.createMany({ data: [...ids].map((userId) => ({ userId, projectId: project.id, ...n })) });
}

export async function notifyUser(userId: string | null | undefined, projectId: string, n: { kind: string; title: string; href: string }, exceptUserId?: string) {
  if (!userId || userId === exceptUserId) return;
  await prisma.notification.create({ data: { userId, projectId, ...n } });
}
