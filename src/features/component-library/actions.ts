"use server";

import { z } from "zod";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { fail, refreshUx, type Result } from "@/server/action";
import { isFigmaUrl } from "@/lib/figma";
import { COMPONENT_STATES } from "@/features/screens/labels";

const compIn = z.object({
  name: z.string().trim().min(2, "Name the component").max(80),
  category: z.string().trim().max(40).nullable().optional(),
  variants: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
  states: z.array(z.enum(COMPONENT_STATES)).optional(),
  props: z.array(z.object({ name: z.string().trim().min(1, "Every prop needs a name").max(60), type: z.string().trim().max(120), default: z.string().trim().max(120) })).max(60).optional(),
  usageNotes: z.string().trim().max(5000).nullable().optional(),
  figmaUrl: z.string().trim().max(1000).nullable().optional().refine((v) => !v || isFigmaUrl(v), "Paste a link to a Figma file (https://www.figma.com/…)"),
});

/** Creates a component, or updates it when `id` is given. */
export async function saveComponent(projectKey: string, id: string | null, input: Partial<z.input<typeof compIn>>): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const p = ctx.project.id;
    const d = id ? compIn.partial().parse(input) : compIn.parse(input);
    const before = id ? await prisma.component.findFirstOrThrow({ where: { id, projectId: p } }) : null;
    if (d.name && (await prisma.component.count({ where: { projectId: p, name: { equals: d.name, mode: "insensitive" }, NOT: { id: id ?? "" } } }))) throw new Error(`There's already a component called ${d.name}.`);
    const data = { ...d, ...(d.variants && { variants: [...new Set(d.variants)] }), ...(d.category !== undefined && { category: d.category || null }), ...(d.usageNotes !== undefined && { usageNotes: d.usageNotes || null }), ...(d.figmaUrl !== undefined && { figmaUrl: d.figmaUrl || null }) };
    const after = before ? await prisma.component.update({ where: { id: before.id }, data }) : await prisma.component.create({ data: { ...data, name: d.name!, projectId: p } });
    await audit({
      actorId: ctx.user.id, projectId: p, action: before ? "UPDATE" : "CREATE", entityType: "Component", entityId: after.id,
      summary: `${before ? "updated" : "added"} component ${after.name}`, ...(before ? diff(before as never, after as never) : { after: { name: after.name, category: after.category } }),
    });
    refreshUx(ctx.project.key);
    return { ok: true, data: { id: after.id } };
  } catch (e) { return fail(e); }
}

export async function deleteComponent(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const c = await prisma.component.findFirstOrThrow({ where: { id, projectId: ctx.project.id }, include: { screens: { select: { screenId: true } } } });
    const used = new Set(c.screens.map((s) => s.screenId)).size;
    if (used) throw new Error(`${c.name} is used on ${used} screen${used === 1 ? "" : "s"}. Remove it there first.`);
    await prisma.component.delete({ where: { id } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "Component", entityId: id, summary: `deleted component ${c.name}`, before: { name: c.name, category: c.category, variants: c.variants } });
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}
