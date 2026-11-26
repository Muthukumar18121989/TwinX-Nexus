import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/rbac/access";
import { ProjectsAdmin } from "@/features/admin/projects-admin";

export const metadata = { title: "Projects" };

export default async function AdminProjectsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const admin = await requireAdmin();
  const { new: openNew } = await searchParams;
  const [projects, users] = await Promise.all([
    prisma.project.findMany({
      where: { organizationId: admin.organizationId },
      include: { members: { include: { user: { select: { id: true, name: true, email: true, image: true } } } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.user.findMany({ where: { organizationId: admin.organizationId }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
  ]);
  const owners = new Map(users.map((u) => [u.id, u]));
  const rows = projects.map((p) => ({
    id: p.id, key: p.key, name: p.name, description: p.description, phase: p.phase, color: p.color,
    owner: p.ownerId ? owners.get(p.ownerId)?.name ?? owners.get(p.ownerId)?.email ?? "—" : "—",
    ownerId: p.ownerId,
    status: p.archivedAt ? "ARCHIVED" : "ACTIVE",
    memberCount: p.members.length,
    members: p.members.map((m) => ({ id: m.id, role: m.role, user: m.user })),
    createdAt: p.createdAt,
  }));
  return <ProjectsAdmin rows={rows} users={users} openNew={openNew === "1"} />;
}
