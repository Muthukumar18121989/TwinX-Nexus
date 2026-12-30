"use server";

import { z } from "zod";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { assertProjectPerson } from "@/server/members";
import { fail, refreshModules, type Result } from "@/server/action";
import { isHttpUrl } from "@/features/build/rules";
import { registryByCategory, registryBySlug } from "./config";

const itemIn = z.object({
  name: z.string().trim().min(2, "Give it a name").max(120),
  status: z.string(),
  ownerId: z.string().nullable(),
  details: z.record(z.string(), z.string().trim().max(2000)),
}).partial();

/** Adds an entry to one of the architecture registers, or updates it when `id` is given. Only the given details change. */
export async function saveItem(projectKey: string, slug: string, id: string | null, input: z.input<typeof itemIn>): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
    const reg = registryBySlug(slug);
    if (!reg) throw new Error("That register doesn't exist.");
    const d = itemIn.parse(input);
    const p = ctx.project.id;
    if (d.status !== undefined && !reg.statuses.includes(d.status)) throw new Error("Choose a status from the list.");
    for (const [k, v] of Object.entries(d.details ?? {})) {
      const f = reg.fields.find((x) => x.key === k);
      if (!f) throw new Error("Unknown field.");
      if (v && f.type === "url" && !isHttpUrl(v)) throw new Error(`${f.label}: paste a full link, starting with https://`);
      if (v && f.type === "select" && !f.options!.includes(v)) throw new Error(`${f.label}: choose from the list.`);
    }
    if (d.ownerId) await assertProjectPerson(ctx.project, d.ownerId);
    const before = id ? await prisma.techItem.findFirstOrThrow({ where: { id, projectId: p, category: reg.category } }) : null;
    if (!before && !d.name) throw new Error("Give it a name");
    const data = { ...d, ...(d.details && { details: { ...((before?.details ?? {}) as Record<string, string>), ...d.details } }) };
    const after = before ? await prisma.techItem.update({ where: { id: before.id }, data }) : await prisma.techItem.create({ data: { status: reg.statuses[0], ...data, name: d.name!, category: reg.category, projectId: p } });
    await audit({ actorId: ctx.user.id, projectId: p, action: before ? "UPDATE" : "CREATE", entityType: "TechItem", entityId: after.id, summary: `${before ? "updated" : "added"} ${reg.singular.toLowerCase()} ${after.name}`, ...(before ? diff(before as never, after as never) : { after: { name: after.name, details: after.details } }) });
    refreshModules(ctx.project.key, "architecture");
    return { ok: true, data: { id: after.id } };
  } catch (e) { return fail(e); }
}

export async function deleteItem(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
    const t = await prisma.techItem.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    await prisma.techItem.delete({ where: { id } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "TechItem", entityId: id, summary: `deleted ${registryByCategory(t.category)?.singular.toLowerCase() ?? "entry"} ${t.name}`, before: { name: t.name, status: t.status, details: t.details } });
    refreshModules(ctx.project.key, "architecture");
    return { ok: true };
  } catch (e) { return fail(e); }
}
