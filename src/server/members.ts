import "server-only";
import { prisma } from "@/server/db";

/** People who can own work in a project: its members, plus admins and project heads. */
export async function projectPeople(projectId: string, organizationId: string) {
  const [members, leads] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId, user: { isActive: true } }, include: { user: { select: { id: true, name: true, email: true, image: true } } } }),
    prisma.user.findMany({ where: { organizationId, isActive: true, OR: [{ isAdmin: true }, { isProjectHead: true }] }, select: { id: true, name: true, email: true, image: true } }),
  ]);
  const map = new Map<string, { id: string; name: string | null; email: string; image: string | null; role: string | null }>();
  for (const m of members) map.set(m.user.id, { ...m.user, role: m.role });
  for (const u of leads) if (!map.has(u.id)) map.set(u.id, { ...u, role: null });
  return [...map.values()].sort((a, b) => (a.name ?? a.email).localeCompare(b.name ?? b.email));
}
export type Person = Awaited<ReturnType<typeof projectPeople>>[number];
