import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { listViews } from "@/features/views/actions";
import { DiagramList } from "@/features/diagrams/list";

export const metadata = { title: "Diagrams" };

export default async function DiagramsPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string }> }) {
  const ctx = await requirePageAccess((await params).projectKey, "ARCHITECTURE", "VIEW");
  const [rows, views] = await Promise.all([
    prisma.diagram.findMany({ where: { projectId: ctx.project.id }, orderBy: { createdAt: "asc" }, select: { id: true, title: true, kind: true, description: true, source: true, createdById: true, updatedAt: true } }),
    listViews(ctx.project.key, "diagrams"),
  ]);
  const users = new Map((await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.createdById).filter((x): x is string => !!x) } }, select: { id: true, name: true, email: true } })).map((u) => [u.id, u.name ?? u.email]));
  return (
    <DiagramList
      projectKey={ctx.project.key} savedViews={views} canEdit={atLeast(ctx.access.ARCHITECTURE, "EDIT") && !ctx.project.archivedAt} initialOpen={(await searchParams).open ?? null}
      rows={rows.map(({ createdById, ...d }) => ({ ...d, description: d.description ?? "", source: d.source ?? "", by: (createdById && users.get(createdById)) || "Someone" }))}
    />
  );
}
