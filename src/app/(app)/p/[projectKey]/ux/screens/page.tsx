import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { projectPeople } from "@/server/members";
import { listViews } from "@/features/views/actions";
import { UxHeader } from "@/features/shared/ux-header";
import { ScreenLibrary } from "@/features/screens/library";

export const metadata = { title: "Screens" };

export default async function ScreensPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string; view?: string }> }) {
  const { projectKey } = await params;
  const sp = await searchParams;
  const ctx = await requirePageAccess(projectKey, "UX", "VIEW");
  const p = ctx.project.id;
  const seesReqs = ctx.access.REQUIREMENTS !== "NONE";
  const [screens, links, people, nodes, views, comments] = await Promise.all([
    prisma.screen.findMany({
      where: { projectId: p }, orderBy: { code: "asc" },
      include: {
        versions: { where: { storageKey: { not: null } }, orderBy: { version: "desc" }, take: 1, select: { id: true } },
        _count: { select: { components: true, hotspots: true } },
      },
    }),
    seesReqs ? prisma.entityLink.findMany({ where: { projectId: p, OR: [{ fromType: "REQUIREMENT", toType: "SCREEN" }, { fromType: "SCREEN", toType: "REQUIREMENT" }] }, select: { fromType: true, fromId: true, toId: true } }) : [],
    projectPeople(p, ctx.user.organizationId),
    prisma.flowNode.findMany({ where: { flow: { projectId: p }, screenId: { not: null } }, select: { screenId: true, flow: { select: { id: true, code: true, name: true } } } }),
    listViews(ctx.project.key, "screens"),
    prisma.comment.groupBy({ by: ["entityId"], where: { projectId: p, entityType: "SCREEN" }, _count: true }),
  ]);
  const pairs = links.map((l) => (l.fromType === "SCREEN" ? [l.fromId, l.toId] : [l.toId, l.fromId]));
  const reqs = new Map((await prisma.requirement.findMany({ where: { projectId: p, id: { in: pairs.map((x) => x[1]) } }, select: { id: true, code: true, title: true } })).map((r) => [r.id, r]));
  const who = new Map(people.map((u) => [u.id, u]));
  const commentCount = new Map(comments.map((c) => [c.entityId, c._count]));
  const rows = screens.map((s) => {
    const designer = s.designerId ? who.get(s.designerId) ?? null : null;
    return {
      id: s.id, code: s.code, name: s.name, module: s.module ?? "", route: s.route ?? "", designStatus: s.designStatus as string, buildStatus: s.buildStatus as string,
      designerId: s.designerId, designer, figmaUrl: s.figmaUrl, version: s.version, imageId: s.versions[0]?.id ?? null,
      components: s._count.components, hotspots: s._count.hotspots, comments: commentCount.get(s.id) ?? 0, updatedAt: s.updatedAt, readyForDevAt: s.readyForDevAt,
      requirements: pairs.filter((x) => x[0] === s.id).map((x) => reqs.get(x[1])).filter((r) => !!r),
      flows: [...new Map(nodes.filter((n) => n.screenId === s.id).map((n) => [n.flow.id, n.flow])).values()],
    };
  });
  return (
    <>
      <UxHeader projectKey={ctx.project.key} />
      <ScreenLibrary
        projectKey={ctx.project.key} rows={rows} people={people} savedViews={views} me={{ id: ctx.user.id }}
        canEdit={atLeast(ctx.access.UX, "EDIT") && !ctx.project.archivedAt}
        initialOpen={sp.open ?? null} initialView={sp.view === "grid" ? "grid" : "table"}
      />
    </>
  );
}
