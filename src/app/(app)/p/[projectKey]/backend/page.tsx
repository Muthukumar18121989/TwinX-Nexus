import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { canApproveTech } from "@/server/rbac/tech";
import { projectPeople } from "@/server/members";
import { linkPairs } from "@/server/links";
import { listViews } from "@/features/views/actions";
import { ApiTracker, type ApiRow } from "@/features/apis/tracker";

export const metadata = { title: "Backend" };

const pretty = (v: unknown) => (v === null || v === undefined ? "" : JSON.stringify(v, null, 2));

export default async function BackendPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string }> }) {
  const { projectKey } = await params;
  const sp = await searchParams;
  const ctx = await requirePageAccess(projectKey, "BACKEND", "VIEW");
  const p = ctx.project.id;
  const seesUx = atLeast(ctx.access.UX, "VIEW"), seesSprints = atLeast(ctx.access.SPRINTS, "VIEW");
  const [apis, services, people, sprints, screens, pairs, views, notes] = await Promise.all([
    prisma.api.findMany({ where: { projectId: p }, orderBy: { code: "asc" } }),
    prisma.service.findMany({ where: { projectId: p }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    projectPeople(p, ctx.user.organizationId),
    seesSprints ? prisma.sprint.findMany({ where: { projectId: p }, orderBy: { startDate: "asc" }, select: { id: true, name: true } }) : [],
    seesUx ? prisma.screen.findMany({ where: { projectId: p }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, buildStatus: true } }) : [],
    seesUx ? linkPairs(p, "API", "SCREEN") : [],
    listViews(ctx.project.key, "apis"),
    prisma.approval.findMany({ where: { projectId: p, entityType: "API", toState: "CHANGES_REQUESTED" }, orderBy: { createdAt: "asc" }, select: { entityId: true, comment: true } }),
  ]);
  const screenById = new Map(screens.map((s) => [s.id, s])), lastNote = new Map(notes.map((n) => [n.entityId, n.comment]));
  const rows: ApiRow[] = apis.map((a) => ({
    id: a.id, code: a.code, method: a.method, path: a.path, description: a.description ?? "", ownerId: a.ownerId, status: a.status, testStatus: a.testStatus, environments: a.environments, sprintId: a.sprintId, serviceId: a.serviceId,
    contractStatus: a.contractStatus, changesNote: a.contractStatus === "CHANGES_REQUESTED" ? lastNote.get(a.id) ?? null : null, request: pretty(a.requestSchema), response: pretty(a.responseSchema), updatedAt: a.updatedAt,
    screens: pairs.filter((x) => x[0] === a.id).map((x) => screenById.get(x[1])).filter((s) => !!s),
  }));
  const live = !ctx.project.archivedAt;
  return (
    <ApiTracker
      projectKey={ctx.project.key} rows={rows} people={people} services={services} sprints={seesSprints ? sprints : null} screenOptions={seesUx ? screens.map((s) => ({ id: s.id, label: `${s.code} · ${s.name}` })) : null}
      savedViews={views} me={{ id: ctx.user.id }} canEdit={live && atLeast(ctx.access.BACKEND, "EDIT")} canApprove={live && canApproveTech(ctx)} initialOpen={sp.open ?? null}
    />
  );
}
