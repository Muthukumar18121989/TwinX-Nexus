import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { listViews } from "@/features/views/actions";
import { UxHeader } from "@/features/shared/ux-header";
import { ComponentLibrary, type PropDef } from "@/features/component-library/library";

export const metadata = { title: "Components" };

export default async function ComponentsPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string }> }) {
  const { projectKey } = await params;
  const ctx = await requirePageAccess(projectKey, "UX", "VIEW");
  const [comps, views] = await Promise.all([
    prisma.component.findMany({ where: { projectId: ctx.project.id }, orderBy: { name: "asc" }, include: { screens: { select: { screen: { select: { id: true, code: true, name: true } } } } } }),
    listViews(ctx.project.key, "components"),
  ]);
  const rows = comps.map((c) => ({
    id: c.id, name: c.name, category: c.category ?? "", variants: c.variants, states: c.states, props: (Array.isArray(c.props) ? c.props : []) as PropDef[], usageNotes: c.usageNotes ?? "", figmaUrl: c.figmaUrl ?? "", updatedAt: c.updatedAt,
    screens: [...new Map(c.screens.map((s) => [s.screen.id, s.screen])).values()].sort((a, b) => a.code.localeCompare(b.code)),
  }));
  return (
    <>
      <UxHeader projectKey={ctx.project.key} />
      <ComponentLibrary projectKey={ctx.project.key} rows={rows} savedViews={views} canEdit={atLeast(ctx.access.UX, "EDIT") && !ctx.project.archivedAt} initialOpen={(await searchParams).open ?? null} />
    </>
  );
}
