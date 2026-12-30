import { notFound } from "next/navigation";
import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { projectPeople } from "@/server/members";
import { listViews } from "@/features/views/actions";
import { registryBySlug } from "@/features/registry/config";
import { RegistryList } from "@/features/registry/list";

export async function generateMetadata({ params }: { params: Promise<{ register: string }> }) {
  return { title: registryBySlug((await params).register)?.title };
}

export default async function RegisterPage({ params, searchParams }: { params: Promise<{ projectKey: string; register: string }>; searchParams: Promise<{ open?: string }> }) {
  const { projectKey, register } = await params;
  const ctx = await requirePageAccess(projectKey, "ARCHITECTURE", "VIEW");
  const reg = registryBySlug(register);
  if (!reg) notFound();
  const [items, people, views] = await Promise.all([
    prisma.techItem.findMany({ where: { projectId: ctx.project.id, category: reg.category }, orderBy: { createdAt: "asc" } }),
    projectPeople(ctx.project.id, ctx.user.organizationId),
    listViews(ctx.project.key, reg.slug),
  ]);
  return (
    <RegistryList
      key={reg.slug} projectKey={ctx.project.key} slug={reg.slug} people={people} savedViews={views} canEdit={atLeast(ctx.access.ARCHITECTURE, "EDIT") && !ctx.project.archivedAt} initialOpen={(await searchParams).open ?? null}
      rows={items.map((t) => { const d = (t.details ?? {}) as Record<string, string>; return { ...Object.fromEntries(reg.fields.map((f) => [f.key, d[f.key] ?? ""])), id: t.id, name: t.name, status: t.status ?? reg.statuses[0], ownerId: t.ownerId }; })}
    />
  );
}
