import { notFound } from "next/navigation";
import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { PrdEditor } from "@/features/prd/editor";

export async function generateMetadata({ params }: { params: Promise<{ projectKey: string; id: string }> }) {
  const { id } = await params;
  const d = await prisma.prdDoc.findUnique({ where: { id }, select: { title: true } });
  return { title: d?.title ?? "Document" };
}

export default async function PrdPage({ params }: { params: Promise<{ projectKey: string; id: string }> }) {
  const { projectKey, id } = await params;
  const ctx = await requirePageAccess(projectKey, "REQUIREMENTS", "VIEW");
  const d = await prisma.prdDoc.findFirst({ where: { id, projectId: ctx.project.id } });
  if (!d) notFound();
  const users = await prisma.user.findMany({ where: { id: { in: [d.authorId, d.updatedById ?? d.authorId] } }, select: { id: true, name: true, email: true, image: true } });
  return (
    <PrdEditor
      projectKey={ctx.project.key}
      doc={{ id: d.id, title: d.title, template: d.template, status: d.status, content: d.content as object, updatedAt: d.updatedAt, authorId: d.authorId, updatedById: d.updatedById }}
      users={users}
      canEdit={atLeast(ctx.access.REQUIREMENTS, "EDIT") && !ctx.project.archivedAt}
      canApprove={atLeast(ctx.access.REQUIREMENTS, "APPROVE") && !ctx.project.archivedAt}
    />
  );
}
