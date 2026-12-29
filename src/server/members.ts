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

/** Throws unless the user can own work in this project (same people projectPeople lists). */
export async function assertProjectPerson(project: { id: string; organizationId: string }, userId: string | null | undefined, what = "owner") {
  if (!userId) return;
  const ok = (await prisma.projectMember.count({ where: { projectId: project.id, userId } })) > 0 ||
    (await prisma.user.count({ where: { id: userId, organizationId: project.organizationId, OR: [{ isAdmin: true }, { isProjectHead: true }] } })) > 0;
  if (!ok) throw new Error(`The ${what} must be a member of this project.`);
}
