import { notFound } from "next/navigation";
import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { projectPeople } from "@/server/members";
import { ScreenDetail } from "@/features/screens/detail";
import type { ScreenSnapshot } from "@/features/screens/service";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  return { title: (await params).code };
}

export default async function ScreenPage({ params }: { params: Promise<{ projectKey: string; code: string }> }) {
  const { projectKey, code } = await params;
  const ctx = await requirePageAccess(projectKey, "UX", "VIEW");
  const p = ctx.project.id;
  const seesReqs = ctx.access.REQUIREMENTS !== "NONE";
  const s = await prisma.screen.findUnique({
    where: { projectId_code: { projectId: p, code: code.toUpperCase() } },
    include: {
      components: { orderBy: [{ order: "asc" }, { id: "asc" }], include: { component: { select: { id: true, name: true, category: true, variants: true } } } },
      hotspots: { orderBy: [{ order: "asc" }, { id: "asc" }] },
      versions: { orderBy: { version: "desc" }, select: { id: true, version: true, note: true, fileName: true, storageKey: true, width: true, height: true, snapshot: true, createdById: true, createdAt: true } },
      iaNodes: { select: { id: true, label: true } },
    },
  });
  if (!s) notFound();
  const [people, library, screens, links, requirements, flowNodes, comments, activity, lastDecision] = await Promise.all([
    projectPeople(p, ctx.user.organizationId),
    prisma.component.findMany({ where: { projectId: p }, select: { id: true, name: true, category: true }, orderBy: { name: "asc" } }),
    prisma.screen.findMany({ where: { projectId: p }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    prisma.entityLink.findMany({ where: { projectId: p, OR: [{ fromType: "REQUIREMENT", toType: "SCREEN", toId: s.id }, { fromType: "SCREEN", fromId: s.id, toType: "REQUIREMENT" }] }, select: { fromType: true, fromId: true, toId: true } }),
    seesReqs ? prisma.requirement.findMany({ where: { projectId: p }, select: { id: true, code: true, title: true, status: true }, orderBy: { code: "asc" } }) : [],
    prisma.flowNode.findMany({ where: { screenId: s.id, flow: { projectId: p } }, select: { flow: { select: { id: true, code: true, name: true } } } }),
    prisma.comment.findMany({ where: { projectId: p, entityType: "SCREEN", entityId: s.id }, orderBy: { createdAt: "asc" }, select: { id: true, authorId: true, body: true, createdAt: true } }),
    prisma.auditLog.findMany({ where: { projectId: p, entityType: "Screen", entityId: s.id }, orderBy: { createdAt: "desc" }, take: 40, select: { id: true, actorId: true, summary: true, createdAt: true } }),
    prisma.approval.findFirst({ where: { projectId: p, entityType: "SCREEN", entityId: s.id }, orderBy: { createdAt: "desc" }, select: { toState: true, comment: true, actorId: true, createdAt: true } }),
  ]);
  const userIds = [...new Set([...comments.map((c) => c.authorId), ...activity.map((a) => a.actorId), ...s.versions.map((v) => v.createdById), ...(lastDecision ? [lastDecision.actorId] : [])])];
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true, image: true } });
  const linked = new Set(links.map((l) => (l.fromType === "REQUIREMENT" ? l.fromId : l.toId)));
  return (
    <ScreenDetail
      projectKey={ctx.project.key}
      screen={{
        id: s.id, code: s.code, name: s.name, module: s.module ?? "", route: s.route ?? "", figmaUrl: s.figmaUrl ?? "", designStatus: s.designStatus, buildStatus: s.buildStatus, version: s.version,
        designerId: s.designerId, readyForDevAt: s.readyForDevAt, a11yNotes: s.a11yNotes ?? "", responsiveNotes: (s.responsiveNotes ?? {}) as Record<string, string>,
      }}
      components={s.components.map((c) => ({
        id: c.id, componentId: c.componentId, base: c.component.name, type: c.component.category, variants: c.component.variants, instanceName: c.instanceName, variant: c.variant, states: c.states,
        functionality: c.functionality, validationRules: c.validationRules, dataBinding: c.dataBinding, interactions: c.interactions, targetScreenId: c.targetScreenId,
      }))}
      hotspots={s.hotspots.map((h) => ({ id: h.id, x: h.x, y: h.y, w: h.w, h: h.h, note: h.note, screenComponentId: h.screenComponentId }))}
      versions={s.versions.map(({ storageKey, snapshot, ...v }) => ({ ...v, hasImage: !!storageKey, snapshot: snapshot as unknown as ScreenSnapshot | null }))}
      iaNodes={s.iaNodes}
      flows={[...new Map(flowNodes.map((n) => [n.flow.id, n.flow])).values()]}
      requirements={requirements.filter((r) => linked.has(r.id))}
      requirementOptions={seesReqs ? requirements.map((r) => ({ id: r.id, label: `${r.code} · ${r.title}` })) : null}
      people={people} library={library} screens={screens} comments={comments} activity={activity} users={users}
      changesRequested={lastDecision?.toState === "CHANGES_REQUESTED" && s.designStatus === "IN_DESIGN" ? lastDecision : null}
      canEdit={atLeast(ctx.access.UX, "EDIT") && !ctx.project.archivedAt}
      canApprove={atLeast(ctx.access.UX, "APPROVE") && !ctx.project.archivedAt}
      buildHref={atLeast(ctx.access.FRONTEND, "VIEW") ? `/p/${ctx.project.key}/frontend?open=${s.id}` : null}
      me={{ id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, image: null }}
    />
  );
}
