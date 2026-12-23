import { notFound } from "next/navigation";
import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { FlowEditor } from "@/features/flows/editor";

export const metadata = { title: "User flow" };

export default async function FlowPage({ params }: { params: Promise<{ projectKey: string; id: string }> }) {
  const { projectKey, id } = await params;
  const ctx = await requirePageAccess(projectKey, "UX", "VIEW");
  const p = ctx.project.id;
  const seesReqs = ctx.access.REQUIREMENTS !== "NONE";
  const f = await prisma.userFlow.findFirst({ where: { id, projectId: p }, include: { nodes: true, edges: true, stories: { select: { id: true, code: true, asA: true, iWant: true }, orderBy: { code: "asc" } } } });
  if (!f) notFound();
  const [screens, stories, comments, last] = await Promise.all([
    prisma.screen.findMany({
      where: { projectId: p }, orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, designStatus: true, versions: { where: { storageKey: { not: null } }, orderBy: { version: "desc" }, take: 1, select: { id: true } } },
    }),
    seesReqs ? prisma.userStory.findMany({ where: { projectId: p }, select: { id: true, code: true, iWant: true }, orderBy: { code: "asc" } }) : [],
    prisma.comment.findMany({ where: { projectId: p, entityType: "USER_FLOW", entityId: id }, orderBy: { createdAt: "asc" }, select: { id: true, authorId: true, body: true, createdAt: true } }),
    prisma.approval.findFirst({ where: { projectId: p, entityType: "USER_FLOW", entityId: id }, orderBy: { createdAt: "desc" }, select: { toState: true, comment: true } }),
  ]);
  const users = await prisma.user.findMany({ where: { id: { in: comments.map((c) => c.authorId) } }, select: { id: true, name: true, email: true, image: true } });
  return (
    <FlowEditor
      projectKey={ctx.project.key}
      flow={{ id: f.id, code: f.code, name: f.name, persona: f.persona ?? "", description: f.description ?? "", status: f.status, graphVersion: f.graphVersion }}
      graph={{ nodes: f.nodes.map(({ id, kind, label, x, y, screenId }) => ({ id, kind, label, x, y, screenId })), edges: f.edges.map(({ id, sourceId, targetId, label }) => ({ id, sourceId, targetId, label })) }}
      screens={screens.map(({ versions, ...s }) => ({ ...s, imageId: versions[0]?.id ?? null }))}
      stories={seesReqs ? f.stories : []} storyOptions={seesReqs ? stories.map((s) => ({ id: s.id, label: `${s.code} · ${s.iWant}` })) : null}
      comments={comments} users={users} changesNote={f.status === "CHANGES_REQUESTED" ? last?.comment ?? null : null}
      canEdit={atLeast(ctx.access.UX, "EDIT") && !ctx.project.archivedAt} canApprove={atLeast(ctx.access.UX, "APPROVE") && !ctx.project.archivedAt}
      me={{ id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, image: null }}
    />
  );
}
