import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { listViews } from "@/features/views/actions";
import { UxHeader } from "@/features/shared/ux-header";
import { IAView } from "@/features/ia/ia-view";

export const metadata = { title: "Information architecture" };

export default async function IAPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ view?: string }> }) {
  const { projectKey } = await params;
  const ctx = await requirePageAccess(projectKey, "UX", "VIEW");
  const p = ctx.project.id;
  const [nodes, screens, views] = await Promise.all([
    prisma.iANode.findMany({ where: { projectId: p }, select: { id: true, parentId: true, label: true, order: true, status: true, screenId: true } }),
    prisma.screen.findMany({ where: { projectId: p }, select: { id: true, code: true, name: true, designStatus: true }, orderBy: { code: "asc" } }),
    listViews(ctx.project.key, "ia"),
  ]);
  return (
    <>
      <UxHeader projectKey={ctx.project.key} />
      <IAView projectKey={ctx.project.key} nodes={nodes} screens={screens} savedViews={views} canEdit={atLeast(ctx.access.UX, "EDIT") && !ctx.project.archivedAt} initialView={(await searchParams).view === "table" ? "table" : "tree"} />
    </>
  );
}
