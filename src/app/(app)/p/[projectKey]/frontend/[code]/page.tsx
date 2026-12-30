import { notFound } from "next/navigation";
import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { BuildCompare } from "@/features/build/compare";
import type { Checklist } from "@/features/build/rules";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  return { title: `Compare ${(await params).code}` };
}

export default async function ComparePage({ params }: { params: Promise<{ projectKey: string; code: string }> }) {
  const { projectKey, code } = await params;
  const ctx = await requirePageAccess(projectKey, "FRONTEND", "VIEW");
  const s = await prisma.screen.findUnique({
    where: { projectId_code: { projectId: ctx.project.id, code: code.toUpperCase() } },
    include: {
      versions: { where: { storageKey: { not: null } }, orderBy: { version: "desc" }, take: 1, select: { id: true, version: true, width: true, height: true } },
      buildShots: { orderBy: { createdAt: "desc" }, take: 12, select: { id: true, fileName: true, width: true, height: true, createdAt: true, createdById: true } },
    },
  });
  if (!s) notFound();
  const users = await prisma.user.findMany({ where: { id: { in: s.buildShots.map((b) => b.createdById) } }, select: { id: true, name: true } });
  const live = !ctx.project.archivedAt, seesUx = atLeast(ctx.access.UX, "VIEW");
  return (
    <BuildCompare
      projectKey={ctx.project.key} seesUx={seesUx} canEdit={live && atLeast(ctx.access.FRONTEND, "EDIT")} canPassQa={live && (atLeast(ctx.access.FRONTEND, "EDIT") || atLeast(ctx.access.UX, "EDIT"))}
      screen={{ id: s.id, code: s.code, name: s.name, buildStatus: s.buildStatus, stagingUrl: s.stagingUrl, qaPassed: !!(s.checklist as Checklist | null)?.designQa }}
      design={seesUx ? s.versions[0] ?? null : null} shots={s.buildShots.map((b) => ({ ...b, by: users.find((u) => u.id === b.createdById)?.name ?? "Someone" }))}
    />
  );
}
