"use server";

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { fail, refreshUx, type Result } from "@/server/action";
import { IA_STATUSES } from "./tree";

const label = z.string().trim().min(1, "Name the page").max(120);
const patchIn = z.object({ label: label.optional(), status: z.enum(IA_STATUSES).optional(), screenId: z.string().nullable().optional() });

/** Tree edits in one project run one at a time, so two moves at once can't create a loop or duplicate positions. */
const lockTree = (tx: Prisma.TransactionClient, projectId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ia:${projectId}`}))`;

async function checkScreen(projectId: string, screenId?: string | null) {
  if (screenId && !(await prisma.screen.count({ where: { id: screenId, projectId } }))) throw new Error("That screen isn't in this project.");
}

export async function createIANode(projectKey: string, input: { parentId: string | null; label: string; screenId?: string | null }): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const p = ctx.project.id;
    const name = label.parse(input.label);
    await checkScreen(p, input.screenId);
    const node = await prisma.$transaction(async (tx) => {
      await lockTree(tx, p);
      if (input.parentId && !(await tx.iANode.count({ where: { id: input.parentId, projectId: p } }))) throw new Error("The parent page no longer exists.");
      const last = await tx.iANode.aggregate({ where: { projectId: p, parentId: input.parentId }, _max: { order: true } });
      return tx.iANode.create({ data: { projectId: p, parentId: input.parentId, label: name, screenId: input.screenId ?? null, order: (last._max.order ?? -1) + 1 } });
    });
    await audit({ actorId: ctx.user.id, projectId: p, action: "CREATE", entityType: "IANode", entityId: node.id, summary: `added ${name} to the information architecture` });
    refreshUx(ctx.project.key);
    return { ok: true, data: { id: node.id } };
  } catch (e) { return fail(e); }
}

export async function updateIANode(projectKey: string, id: string, patch: z.input<typeof patchIn>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const d = patchIn.parse(patch);
    const before = await prisma.iANode.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    await checkScreen(ctx.project.id, d.screenId);
    const after = await prisma.iANode.update({ where: { id }, data: d });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "IANode", entityId: id, summary: before.label !== after.label ? `renamed ${before.label} to ${after.label} in the information architecture` : `updated ${after.label} in the information architecture`, ...diff(before, after) });
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Put a node under `parentId` at position `index` (counted without the node itself), and renumber its new siblings. */
export async function moveIANode(projectKey: string, id: string, parentId: string | null, index: number): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const p = ctx.project.id;
    const at = z.number().int().min(0).parse(index);
    const node = await prisma.$transaction(async (tx) => {
      await lockTree(tx, p);
      const all = await tx.iANode.findMany({ where: { projectId: p }, select: { id: true, parentId: true, order: true, label: true }, orderBy: [{ order: "asc" }, { id: "asc" }] });
      const byId = new Map(all.map((n) => [n.id, n]));
      const me = byId.get(id);
      if (!me || (parentId && !byId.has(parentId))) throw new Error("That page no longer exists. Refresh to see the latest tree.");
      for (let a = parentId; a; a = byId.get(a)?.parentId ?? null) if (a === id) throw new Error("A page can't be moved inside itself.");
      const siblings = all.filter((n) => n.parentId === parentId && n.id !== id).map((n) => n.id);
      siblings.splice(Math.min(at, siblings.length), 0, id);
      for (const [order, sid] of siblings.entries()) {
        const s = byId.get(sid)!;
        if (sid === id || s.order !== order) await tx.iANode.update({ where: { id: sid }, data: sid === id ? { parentId, order } : { order } });
      }
      return { label: me.label, from: me.parentId ? byId.get(me.parentId)?.label : "top level", to: parentId ? byId.get(parentId)!.label : "top level" };
    });
    await audit({ actorId: ctx.user.id, projectId: p, action: "UPDATE", entityType: "IANode", entityId: id, summary: node.from === node.to ? `reordered ${node.label} in the information architecture` : `moved ${node.label} under ${node.to}`, before: { parent: node.from }, after: { parent: node.to } });
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Deletes a page and everything nested under it. Linked screens are kept. */
export async function deleteIANode(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const node = await prisma.iANode.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    await prisma.iANode.delete({ where: { id } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "IANode", entityId: id, summary: `removed ${node.label} from the information architecture`, before: { label: node.label, parentId: node.parentId } });
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}
