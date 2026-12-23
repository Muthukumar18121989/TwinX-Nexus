import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { listViews } from "@/features/views/actions";
import { projectPeople } from "@/server/members";
import { BacklogView, type BacklogData } from "@/features/backlog/backlog";

export const metadata = { title: "Epics & stories" };

export default async function BacklogPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string; view?: string }> }) {
  const { projectKey } = await params;
  const sp = await searchParams;
  const ctx = await requirePageAccess(projectKey, "REQUIREMENTS", "VIEW");
  const p = ctx.project.id;
  const [epics, reqLinks, reqs, people, views] = await Promise.all([
    prisma.epic.findMany({
      where: { projectId: p }, orderBy: { code: "asc" },
      include: { features: { orderBy: { code: "asc" }, include: { stories: { orderBy: { code: "asc" } } } } },
    }),
    prisma.entityLink.findMany({ where: { projectId: p, fromType: "REQUIREMENT", toType: { in: ["EPIC", "FEATURE", "USER_STORY"] } }, select: { fromId: true, toId: true } }),
    prisma.requirement.findMany({ where: { projectId: p }, select: { id: true, code: true, title: true, status: true }, orderBy: { code: "asc" } }),
    projectPeople(p, ctx.user.organizationId),
    listViews(ctx.project.key, "stories"),
  ]);
  const reqById = new Map(reqs.map((r) => [r.id, r]));
  const linked = new Map<string, string[]>();
  for (const l of reqLinks) linked.set(l.toId, [...(linked.get(l.toId) ?? []), reqById.get(l.fromId)?.code ?? ""].filter(Boolean));
  const data: BacklogData = epics.map((e) => ({
    id: e.id, code: e.code, title: e.title, description: e.description ?? "", status: e.status, ownerId: e.ownerId, requirements: linked.get(e.id) ?? [],
    features: e.features.map((f) => ({
      id: f.id, code: f.code, title: f.title, description: f.description ?? "", status: f.status, epicId: e.id, requirements: linked.get(f.id) ?? [],
      stories: f.stories.map((s) => ({
        id: s.id, code: s.code, asA: s.asA, iWant: s.iWant, soThat: s.soThat, points: s.points, status: s.status, featureId: f.id,
        acceptanceCriteria: Array.isArray(s.acceptanceCriteria) ? (s.acceptanceCriteria as string[]) : [], requirements: linked.get(s.id) ?? [],
      })),
    })),
  }));
  return (
    <BacklogView
      projectKey={ctx.project.key}
      epics={data}
      requirements={reqs.map((r) => ({ id: r.id, label: `${r.code} · ${r.title}` }))}
      people={people}
      canEdit={atLeast(ctx.access.REQUIREMENTS, "EDIT") && !ctx.project.archivedAt}
      canApprove={atLeast(ctx.access.REQUIREMENTS, "APPROVE") && !ctx.project.archivedAt}
      me={{ id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, image: null }}
      savedViews={views}
      initialOpen={sp.open ?? null}
      initialView={sp.view === "table" ? "table" : "tree"}
    />
  );
}
