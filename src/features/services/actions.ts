"use server";

import { z } from "zod";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { cleanupRecord } from "@/server/links";
import { assertProjectPerson } from "@/server/members";
import { fail, refreshModules, type Result } from "@/server/action";
import { isHttpUrl } from "@/features/build/rules";
import { SERVICE_KINDS, SERVICE_STATUSES } from "@/features/apis/labels";

const opt = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null);
const serviceIn = z.object({
  name: z.string().trim().min(2, "Give it a name").max(80),
  kind: z.enum(SERVICE_KINDS),
  status: z.enum(SERVICE_STATUSES),
  description: opt(2000),
  repoUrl: opt(500).refine((v) => !v || isHttpUrl(v), "Paste a full link, starting with https://"),
  ownerId: z.string().nullable(),
  tables: z.array(z.string().trim().min(1).max(120)).max(500).transform((v) => [...new Set(v)]),
});

/** Creates a service or database, or updates it when `id` is given. */
export async function saveService(projectKey: string, id: string | null, input: Partial<z.input<typeof serviceIn>>): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "BACKEND", "EDIT");
    const p = ctx.project.id;
    const d = id ? serviceIn.partial().parse(input) : serviceIn.partial().required({ name: true, kind: true }).parse(input);
    if (d.ownerId) await assertProjectPerson(ctx.project, d.ownerId);
    const before = id ? await prisma.service.findFirstOrThrow({ where: { id, projectId: p } }) : null;
    if (d.name && (await prisma.service.count({ where: { projectId: p, name: { equals: d.name, mode: "insensitive" }, NOT: { id: id ?? "" } } }))) throw new Error(`There's already a ${d.name} here.`);
    const after = before ? await prisma.service.update({ where: { id: before.id }, data: d }) : await prisma.service.create({ data: { ...d, name: d.name!, kind: d.kind!, projectId: p } });
    await audit({ actorId: ctx.user.id, projectId: p, action: before ? "UPDATE" : "CREATE", entityType: "Service", entityId: after.id, summary: `${before ? "updated" : "added"} ${after.name}`, ...(before ? diff(before as never, after as never) : { after: { name: after.name, kind: after.kind } }) });
    refreshModules(ctx.project.key, "backend");
    return { ok: true, data: { id: after.id } };
  } catch (e) { return fail(e); }
}

export async function deleteService(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "BACKEND", "EDIT");
    const s = await prisma.service.findFirstOrThrow({ where: { id, projectId: ctx.project.id }, include: { _count: { select: { apis: true } } } });
    if (s._count.apis) throw new Error(`${s.name} still has ${s._count.apis} API${s._count.apis === 1 ? "" : "s"}. Move them to another service first.`);
    await prisma.$transaction([...cleanupRecord(ctx.project.id, "SERVICE", id), prisma.service.delete({ where: { id } })]);
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "Service", entityId: id, summary: `deleted ${s.name}`, before: { name: s.name, kind: s.kind, tables: s.tables } });
    refreshModules(ctx.project.key, "backend");
    return { ok: true };
  } catch (e) { return fail(e); }
}
