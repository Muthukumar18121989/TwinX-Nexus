import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { listViews } from "@/features/views/actions";
import { PrdList } from "@/features/prd/list";

export const metadata = { title: "PRDs" };

export default async function PrdListPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ new?: string }> }) {
  const { projectKey } = await params;
  const sp = await searchParams;
  const ctx = await requirePageAccess(projectKey, "REQUIREMENTS", "VIEW");
  const [docs, views] = await Promise.all([
    prisma.prdDoc.findMany({ where: { projectId: ctx.project.id }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, template: true, status: true, authorId: true, updatedById: true, updatedAt: true, createdAt: true, contentText: true } }),
    listViews(ctx.project.key, "prds"),
  ]);
  const ids = [...new Set(docs.flatMap((d) => [d.authorId, d.updatedById ?? d.authorId]))];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, image: true } })).map((u) => [u.id, u]));
  const rows = docs.map((d) => ({
    id: d.id, title: d.title, template: d.template, status: d.status, excerpt: (d.contentText ?? "").replace(/\s+/g, " ").slice(0, 160),
    words: (d.contentText ?? "").split(/\s+/).filter(Boolean).length,
    author: users.get(d.authorId)?.name ?? "Unknown", authorUser: users.get(d.authorId) ?? null,
    updatedBy: users.get(d.updatedById ?? d.authorId)?.name ?? "Unknown", updatedAt: d.updatedAt, createdAt: d.createdAt,
  }));
  return <PrdList projectKey={ctx.project.key} rows={rows} canEdit={atLeast(ctx.access.REQUIREMENTS, "EDIT") && !ctx.project.archivedAt} savedViews={views} openNew={sp.new === "1"} />;
}
