import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/rbac/access";
import { UsersTable } from "@/features/admin/users-table";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const admin = await requireAdmin();
  const [users, projects, lastLogins] = await Promise.all([
    prisma.user.findMany({
      where: { organizationId: admin.organizationId },
      include: { memberships: { include: { project: { select: { key: true, name: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.project.findMany({ where: { organizationId: admin.organizationId, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.auditLog.groupBy({ by: ["actorId"], where: { action: "LOGIN" }, _max: { createdAt: true } }),
  ]);
  const invites = await prisma.invite.findMany({ where: { organizationId: admin.organizationId, acceptedAt: null } });
  const loginMap = new Map(lastLogins.map((l) => [l.actorId, l._max.createdAt]));
  const rows = users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    image: u.image,
    isAdmin: u.isAdmin,
    isProjectHead: u.isProjectHead,
    status: invites.some((i) => i.email === u.email) && !u.isActive ? "INVITED" : u.isActive ? "ACTIVE_USER" : "INACTIVE_USER",
    projects: u.memberships.map((m) => `${m.project.name} (${m.role})`),
    projectCount: u.memberships.length,
    lastLogin: loginMap.get(u.id) ?? null,
    isSelf: u.id === admin.id,
  }));
  return <UsersTable rows={rows} projects={projects} />;
}
