import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import type { AccessLevel, Module, Role } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/auth/session";
import { atLeast, buildMatrix, FULL_ACCESS, type AccessMap } from "./modules";

export class AccessError extends Error {
  constructor(message = "You don't have access to do that.") {
    super(message);
    this.name = "AccessError";
  }
}

export type ProjectContext = {
  user: { id: string; name: string | null; email: string; isAdmin: boolean; isProjectHead: boolean; organizationId: string };
  project: { id: string; key: string; name: string; organizationId: string; archivedAt: Date | null };
  role: Role | null;
  access: AccessMap;
};

export const getMatrix = cache(async (organizationId: string, projectId: string | null) => {
  const rows = await prisma.rolePermission.findMany({
    where: { organizationId, OR: [{ projectId: null }, ...(projectId ? [{ projectId }] : [])] },
  });
  return buildMatrix(rows);
});

/** Resolves the current user's access in a project. Cached per request. */
export const getProjectContext = cache(async (projectKey: string): Promise<ProjectContext | null> => {
  const user = await requireUser();
  const project = await prisma.project.findUnique({
    where: { organizationId_key: { organizationId: user.organizationId, key: projectKey.toUpperCase() } },
    select: { id: true, key: true, name: true, organizationId: true, archivedAt: true },
  });
  if (!project) return null;
  // Admins and Project Heads approve across every project, bypassing the matrix.
  if (user.isAdmin || user.isProjectHead) return { user, project, role: null, access: FULL_ACCESS };
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId: project.id, userId: user.id } },
  });
  if (!member) return null;
  const matrix = await getMatrix(project.organizationId, project.id);
  return { user, project, role: member.role, access: matrix[member.role] };
});

/** For pages: 404 if the user lacks the level (never reveal that the module exists). */
export async function requirePageAccess(projectKey: string, module?: Module, level: AccessLevel = "VIEW") {
  const ctx = await getProjectContext(projectKey);
  if (!ctx) notFound();
  if (module && !atLeast(ctx.access[module], level)) notFound();
  return ctx;
}

/** For server actions / route handlers: throws AccessError. */
export async function requireAccess(projectKey: string, module: Module | null, level: AccessLevel) {
  const ctx = await getProjectContext(projectKey);
  if (!ctx) throw new AccessError("Project not found.");
  if (ctx.project.archivedAt && level !== "VIEW") throw new AccessError("This project is archived.");
  if (module && !atLeast(ctx.access[module], level)) throw new AccessError();
  return ctx;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (!user.isAdmin) notFound();
  return user;
}
