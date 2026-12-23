import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { listViews } from "@/features/views/actions";
import { UxHeader } from "@/features/shared/ux-header";
import { FlowList } from "@/features/flows/list";

export const metadata = { title: "User flows" };

export default async function FlowsPage({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  const ctx = await requirePageAccess(projectKey, "UX", "VIEW");
  const p = ctx.project.id;
  const [flows, screens, views] = await Promise.all([
    prisma.userFlow.findMany({ where: { projectId: p }, orderBy: { code: "asc" }, include: { nodes: { select: { kind: true, screenId: true } }, stories: { select: { code: true }, orderBy: { code: "asc" } } } }),
    prisma.screen.findMany({ where: { projectId: p }, select: { id: true, name: true } }),
    listViews(ctx.project.key, "flows"),
  ]);
  const nameOf = new Map(screens.map((s) => [s.id, s.name]));
  return (
    <>
      <UxHeader projectKey={ctx.project.key} />
      <FlowList
        projectKey={ctx.project.key} savedViews={views} canEdit={atLeast(ctx.access.UX, "EDIT") && !ctx.project.archivedAt}
        rows={flows.map((f) => ({
          id: f.id, code: f.code, name: f.name, persona: f.persona ?? "", description: f.description ?? "", status: f.status, updatedAt: f.updatedAt,
          steps: f.nodes.filter((n) => n.kind !== "START" && n.kind !== "END").length,
          screens: [...new Set(f.nodes.map((n) => nameOf.get(n.screenId ?? "")).filter((x): x is string => !!x))],
          stories: ctx.access.REQUIREMENTS === "NONE" ? [] : f.stories.map((s) => s.code),
        }))}
      />
    </>
  );
}
