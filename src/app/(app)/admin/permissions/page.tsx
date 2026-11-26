import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/rbac/access";
import { buildMatrix } from "@/server/rbac/modules";
import { PermissionMatrix } from "@/features/admin/permission-matrix";

export const metadata = { title: "Permissions" };

export default async function PermissionsPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const admin = await requireAdmin();
  const { project: projectId } = await searchParams;
  const [projects, rows] = await Promise.all([
    prisma.project.findMany({ where: { organizationId: admin.organizationId, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.rolePermission.findMany({ where: { organizationId: admin.organizationId } }),
  ]);
  const scopeId = projects.some((p) => p.id === projectId) ? projectId! : null;
  const orgMatrix = buildMatrix(rows.filter((r) => r.projectId === null));
  const matrix = scopeId ? buildMatrix(rows.filter((r) => r.projectId === null || r.projectId === scopeId)) : orgMatrix;
  const overrides = scopeId ? rows.filter((r) => r.projectId === scopeId).map((r) => `${r.role}:${r.module}`) : [];
  return <PermissionMatrix projects={projects} scopeId={scopeId} matrix={matrix} orgMatrix={orgMatrix} overrides={overrides} />;
}
