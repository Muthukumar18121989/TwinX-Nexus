import "server-only";
import { cache } from "react";
import { prisma } from "@/server/db";
import { buildMatrix, FULL_ACCESS, type AccessMap } from "@/server/rbac/modules";
import { visibleNav } from "@/lib/nav";

export type SwitcherProject = { id: string; key: string; name: string; color: string | null; role: string | null; nav: string[]; archived: boolean };

/** Projects the user can open, with the sidebar slugs they may see in each. */
export const getAccessibleProjects = cache(async (user: { id: string; isAdmin: boolean; isProjectHead: boolean; organizationId: string }) => {
  const projects = await prisma.project.findMany({
    where: user.isAdmin
      ? { organizationId: user.organizationId }
      : user.isProjectHead
        ? { organizationId: user.organizationId, archivedAt: null }
        : { organizationId: user.organizationId, archivedAt: null, members: { some: { userId: user.id } } },
    include: { members: { where: { userId: user.id } } },
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
  });
  const perms = await prisma.rolePermission.findMany({ where: { organizationId: user.organizationId } });
  return projects.map<SwitcherProject>((p) => {
    const role = p.members[0]?.role ?? null;
    let access: AccessMap = FULL_ACCESS;
    if (!user.isAdmin && !user.isProjectHead) {
      const matrix = buildMatrix(perms.filter((r) => r.projectId === null || r.projectId === p.id));
      access = role ? matrix[role] : ({} as AccessMap);
    }
    return {
      id: p.id, key: p.key, name: p.name, color: p.color, role, archived: !!p.archivedAt,
      nav: visibleNav(access, user.isAdmin).map((n) => n.slug),
    };
  });
});
