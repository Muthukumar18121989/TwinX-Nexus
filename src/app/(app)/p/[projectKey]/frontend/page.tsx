import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { projectPeople } from "@/server/members";
import { linkPairs } from "@/server/links";
import { PageHeader } from "@/components/patterns/page-header";
import { listViews } from "@/features/views/actions";
import { BuildTracker, type BuildRow } from "@/features/build/tracker";
import type { Checklist } from "@/features/build/rules";

export const metadata = { title: "Frontend" };

export default async function FrontendPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string; view?: string }> }) {
  const { projectKey } = await params;
  const sp = await searchParams;
  const ctx = await requirePageAccess(projectKey, "FRONTEND", "VIEW");
  const p = ctx.project.id;
  const sees = (m: "UX" | "BACKEND" | "SPRINTS") => atLeast(ctx.access[m], "VIEW");
  const [screens, people, sprints, apis, pairs, views] = await Promise.all([
    prisma.screen.findMany({
      where: { projectId: p }, orderBy: { code: "asc" },
      include: { versions: { where: { storageKey: { not: null } }, orderBy: { version: "desc" }, take: 1, select: { id: true } }, _count: { select: { buildShots: true } } },
    }),
    projectPeople(p, ctx.user.organizationId),
    sees("SPRINTS") ? prisma.sprint.findMany({ where: { projectId: p }, orderBy: { startDate: "asc" }, select: { id: true, name: true, status: true } }) : [],
    sees("BACKEND") ? prisma.api.findMany({ where: { projectId: p }, orderBy: { code: "asc" }, select: { id: true, code: true, method: true, path: true, status: true } }) : [],
    sees("BACKEND") ? linkPairs(p, "SCREEN", "API") : [],
    listViews(ctx.project.key, "build"),
  ]);
  const who = new Map(people.map((u) => [u.id, u]));
  const sprintName = new Map(sprints.map((s) => [s.id, s.name]));
  const apiById = new Map(apis.map((a) => [a.id, a]));
  const rows: BuildRow[] = screens.map((s) => ({
    id: s.id, code: s.code, name: s.name, module: s.module ?? "", route: s.route ?? "", designStatus: s.designStatus, imageId: sees("UX") ? s.versions[0]?.id ?? null : null,
    developerId: s.developerId, developer: s.developerId ? who.get(s.developerId) ?? null : null, buildStatus: s.buildStatus, buildPercent: s.buildPercent, checklist: (s.checklist ?? {}) as Checklist,
    sprintId: s.sprintId, sprint: s.sprintId ? sprintName.get(s.sprintId) ?? "" : "", branch: s.branch, prUrl: s.prUrl, prStatus: s.prStatus, storyPoints: s.storyPoints,
    startDate: s.startDate, dueDate: s.dueDate, blockers: s.blockers, stagingUrl: s.stagingUrl, shots: s._count.buildShots, updatedAt: s.updatedAt,
    apis: pairs.filter((x) => x[0] === s.id).map((x) => apiById.get(x[1])).filter((a) => !!a),
  }));
  return (
    <>
      <PageHeader title="Frontend" description="Every screen from approved design to done: who’s building it, how far along it is, and what’s in the way." />
      <BuildTracker
        projectKey={ctx.project.key} rows={rows} people={people} sprints={sprints} apiOptions={sees("BACKEND") ? apis.map((a) => ({ id: a.id, label: `${a.method} ${a.path}` })) : null} savedViews={views} me={{ id: ctx.user.id }}
        canEdit={atLeast(ctx.access.FRONTEND, "EDIT") && !ctx.project.archivedAt} canPassDesignQa={atLeast(ctx.access.UX, "EDIT") && !ctx.project.archivedAt} seesUx={sees("UX")} seesSprints={sees("SPRINTS")}
        initialOpen={sp.open ?? null} initialView={sp.view === "board" ? "board" : "table"}
      />
    </>
  );
}
