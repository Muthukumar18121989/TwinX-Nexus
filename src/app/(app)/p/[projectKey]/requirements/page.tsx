import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { projectPeople } from "@/server/members";
import { listViews } from "@/features/views/actions";
import { RequirementsRegister } from "@/features/requirements/register";

export const metadata = { title: "Requirements" };

export default async function RequirementsPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string; new?: string; doc?: string }> }) {
  const { projectKey } = await params;
  const sp = await searchParams;
  const ctx = await requirePageAccess(projectKey, "REQUIREMENTS", "VIEW");
  const p = ctx.project.id;
  const [reqs, links, people, docs, comments, views] = await Promise.all([
    prisma.requirement.findMany({ where: { projectId: p }, include: { sourceDocument: { select: { id: true, title: true } } }, orderBy: { code: "asc" } }),
    prisma.entityLink.findMany({ where: { projectId: p, OR: [{ fromType: "REQUIREMENT" }, { toType: "REQUIREMENT" }] }, select: { fromType: true, fromId: true, toType: true, toId: true } }),
    projectPeople(p, ctx.user.organizationId),
    prisma.document.findMany({ where: { projectId: p }, select: { id: true, title: true }, orderBy: { title: "asc" } }),
    prisma.comment.groupBy({ by: ["entityId"], where: { projectId: p, entityType: "REQUIREMENT" }, _count: true }),
    listViews(ctx.project.key, "requirements"),
  ]);
  const counts = new Map<string, Record<string, number>>();
  for (const l of links) {
    const [rid, other] = l.fromType === "REQUIREMENT" ? [l.fromId, l.toType] : [l.toId, l.fromType];
    const c = counts.get(rid) ?? {};
    c[other] = (c[other] ?? 0) + 1;
    counts.set(rid, c);
  }
  const commentCount = new Map(comments.map((c) => [c.entityId, c._count]));
  const owners = new Map(people.map((u) => [u.id, u]));
  const rows = reqs.map((r) => {
    const c = counts.get(r.id) ?? {};
    const owner = r.ownerId ? owners.get(r.ownerId) : undefined;
    return {
      id: r.id, code: r.code, title: r.title, description: r.descriptionText ?? "", type: r.type, priority: r.priority, status: r.status, version: r.version,
      ownerId: r.ownerId, ownerName: owner?.name ?? owner?.email ?? "Unassigned", owner: owner ?? null,
      sourceDocumentId: r.sourceDocumentId, sourceDocument: r.sourceDocument?.title ?? null,
      acceptanceCount: Array.isArray(r.acceptanceCriteria) ? r.acceptanceCriteria.length : 0,
      backlogLinks: (c.EPIC ?? 0) + (c.FEATURE ?? 0) + (c.USER_STORY ?? 0),
      screenLinks: c.SCREEN ?? 0,
      comments: commentCount.get(r.id) ?? 0,
      createdAt: r.createdAt, updatedAt: r.updatedAt,
    };
  });
  return (
    <RequirementsRegister
      projectKey={ctx.project.key}
      rows={rows}
      people={people}
      documents={docs}
      canEdit={atLeast(ctx.access.REQUIREMENTS, "EDIT") && !ctx.project.archivedAt}
      canApprove={atLeast(ctx.access.REQUIREMENTS, "APPROVE") && !ctx.project.archivedAt}
      me={{ id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, image: null }}
      savedViews={views}
      openId={sp.open ?? null}
      openNew={sp.new === "1"}
      newFromDoc={sp.doc ?? null}
    />
  );
}
