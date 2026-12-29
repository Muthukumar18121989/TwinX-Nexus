import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { canApproveTech } from "@/server/rbac/tech";
import { listViews } from "@/features/views/actions";
import { AdrList } from "@/features/adrs/list";

export const metadata = { title: "Architecture decisions" };

export default async function DecisionsPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string }> }) {
  const ctx = await requirePageAccess((await params).projectKey, "ARCHITECTURE", "VIEW");
  const p = ctx.project.id;
  const [adrs, notes, views] = await Promise.all([
    prisma.adr.findMany({ where: { projectId: p }, orderBy: { code: "desc" } }),
    prisma.approval.findMany({ where: { projectId: p, entityType: "ADR", toState: "CHANGES_REQUESTED" }, orderBy: { createdAt: "asc" }, select: { entityId: true, comment: true } }),
    listViews(ctx.project.key, "adrs"),
  ]);
  const authors = new Map((await prisma.user.findMany({ where: { id: { in: adrs.map((a) => a.authorId).filter((x): x is string => !!x) } }, select: { id: true, name: true, email: true, image: true } })).map((u) => [u.id, u]));
  const byId = new Map(adrs.map((a) => [a.id, a])), next = new Map(adrs.filter((a) => a.supersedesId).map((a) => [a.supersedesId!, a])), lastNote = new Map(notes.map((n) => [n.entityId, n.comment]));
  const ref = (a: { id: string; code: string; title: string }) => ({ id: a.id, code: a.code, title: a.title });
  const live = !ctx.project.archivedAt;
  return (
    <AdrList
      projectKey={ctx.project.key} savedViews={views} canEdit={live && atLeast(ctx.access.ARCHITECTURE, "EDIT")} canApprove={live && canApproveTech(ctx)} initialOpen={(await searchParams).open ?? null}
      rows={adrs.map((a) => {
        const by = next.get(a.id), old = a.supersedesId ? byId.get(a.supersedesId) : undefined;
        return {
          id: a.id, code: a.code, title: a.title, context: a.context, decision: a.decision, consequences: a.consequences, state: a.status, status: by?.status === "APPROVED" ? "SUPERSEDED" : a.status, decidedAt: a.decidedAt, updatedAt: a.updatedAt,
          author: a.authorId ? authors.get(a.authorId) ?? null : null, replaces: old ? ref(old) : null, replacedBy: by ? { ...ref(by), approved: by.status === "APPROVED" } : null, changesNote: a.status === "CHANGES_REQUESTED" ? lastNote.get(a.id) ?? null : null,
        };
      })}
    />
  );
}
