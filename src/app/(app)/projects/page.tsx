import { requireUser, seesAllProjects } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { getProjectSummaries } from "@/features/projects/queries";
import { ProjectsDashboard } from "@/features/projects/projects-dashboard";

export const metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const user = await requireUser();
  const projects = await prisma.project.findMany({
    where: { organizationId: user.organizationId, archivedAt: null, ...(seesAllProjects(user) ? {} : { members: { some: { userId: user.id } } }) },
    include: { members: { include: { user: { select: { id: true, name: true, email: true, image: true } } } } },
    orderBy: { updatedAt: "desc" },
  });
  const summaries = await getProjectSummaries(projects.map((p) => p.id));
  const ownerIds = projects.map((p) => p.ownerId).filter(Boolean) as string[];
  const owners = new Map((await prisma.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true, email: true, image: true } })).map((u) => [u.id, u]));
  const rows = projects.map((p) => {
    const s = summaries.get(p.id)!;
    const owner = p.ownerId ? owners.get(p.ownerId) ?? null : null;
    return {
      id: p.id, key: p.key, name: p.name, description: p.description, color: p.color, phase: p.phase,
      owner, ownerName: owner?.name ?? owner?.email ?? "—",
      myRole: p.members.find((m) => m.userId === user.id)?.role ?? null,
      team: p.members.map((m) => m.user),
      ...s,
      sprintName: s.sprint?.name ?? null,
      lastDeployLabel: s.lastDeployment ? `${s.lastDeployment.version} · ${s.lastDeployment.environment}` : null,
      updatedAt: p.updatedAt,
    };
  });
  return (
    <main className="min-w-0 flex-1 overflow-y-auto">
      <ProjectsDashboard rows={rows} userName={user.name ?? user.email} isAdmin={user.isAdmin} />
    </main>
  );
}
