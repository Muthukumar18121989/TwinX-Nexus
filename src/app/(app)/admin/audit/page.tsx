import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/rbac/access";
import { AuditTable } from "@/features/admin/audit-table";

export const metadata = { title: "Audit log" };

export default async function AuditPage() {
  const admin = await requireAdmin();
  const logs = await prisma.auditLog.findMany({
    where: { OR: [{ project: { organizationId: admin.organizationId } }, { projectId: null }] },
    include: { project: { select: { name: true, key: true } } },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });
  const users = await prisma.user.findMany({ where: { organizationId: admin.organizationId }, select: { id: true, name: true, email: true } });
  const um = new Map(users.map((u) => [u.id, u]));
  const orgUserIds = new Set(users.map((u) => u.id));
  const rows = logs
    .filter((l) => l.projectId || orgUserIds.has(l.actorId))
    .map((l) => ({
      id: l.id,
      createdAt: l.createdAt,
      actor: um.get(l.actorId)?.name ?? um.get(l.actorId)?.email ?? "Unknown",
      actorEmail: um.get(l.actorId)?.email ?? null,
      action: l.action,
      entityType: l.entityType,
      entityId: l.entityId,
      project: l.project?.name ?? "Workspace",
      summary: l.summary ?? "",
      before: l.before as Record<string, unknown> | null,
      after: l.after as Record<string, unknown> | null,
    }));
  return <AuditTable rows={rows} />;
}
