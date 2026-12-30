import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { projectPeople } from "@/server/members";
import { listViews } from "@/features/views/actions";
import { ServiceList } from "@/features/services/list";

export const metadata = { title: "Services & databases" };

export default async function ServicesPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string }> }) {
  const ctx = await requirePageAccess((await params).projectKey, "BACKEND", "VIEW");
  const [services, people, views] = await Promise.all([
    prisma.service.findMany({ where: { projectId: ctx.project.id }, orderBy: [{ kind: "desc" }, { name: "asc" }], include: { apis: { orderBy: { path: "asc" }, select: { id: true, method: true, path: true, status: true } } } }),
    projectPeople(ctx.project.id, ctx.user.organizationId),
    listViews(ctx.project.key, "services"),
  ]);
  return (
    <ServiceList
      projectKey={ctx.project.key} people={people} savedViews={views} canEdit={atLeast(ctx.access.BACKEND, "EDIT") && !ctx.project.archivedAt} initialOpen={(await searchParams).open ?? null}
      rows={services.map((s) => ({ id: s.id, name: s.name, kind: s.kind, status: s.status, description: s.description ?? "", repoUrl: s.repoUrl ?? "", ownerId: s.ownerId, tables: s.tables, apis: s.apis, updatedAt: s.updatedAt }))}
    />
  );
}
