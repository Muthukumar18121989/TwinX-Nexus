"use server";

import { z } from "zod";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { nextCode } from "@/server/codes";
import { cleanupRecord } from "@/server/links";
import { fail, refreshModules, type Result } from "@/server/action";
import { transitionAdr, type AdrTransition } from "./service";

const body = z.string().trim().max(20_000);
const adrIn = z.object({ title: z.string().trim().min(4, "Give the decision a title").max(200), context: body, decision: body, consequences: body });

export async function createAdr(projectKey: string, input: { title: string; supersedesId?: string | null }): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
    const p = ctx.project.id;
    const { title } = adrIn.pick({ title: true }).parse(input);
    const old = input.supersedesId ? await prisma.adr.findFirst({ where: { id: input.supersedesId, projectId: p, status: "APPROVED" } }) : null;
    if (input.supersedesId && !old) throw new Error("Only an approved decision can be replaced.");
    if (old) {
      const other = await prisma.adr.findFirst({ where: { projectId: p, supersedesId: old.id }, select: { code: true } });
      if (other) throw new Error(`${other.code} already replaces ${old.code}.`);
    }
    const a = await prisma.$transaction(async (tx) => tx.adr.create({ data: { projectId: p, code: await nextCode(p, ctx.project.key, "ADR", tx), title, context: "", decision: "", consequences: "", authorId: ctx.user.id, supersedesId: old?.id ?? null } }));
    await audit({ actorId: ctx.user.id, projectId: p, action: "CREATE", entityType: "Adr", entityId: a.id, summary: `drafted ${a.code} · ${a.title}${old ? `, to replace ${old.code}` : ""}`, after: { title: a.title } });
    refreshModules(ctx.project.key, "architecture");
    return { ok: true, data: { id: a.id } };
  } catch (e) { return fail(e); }
}

export async function updateAdr(projectKey: string, id: string, patch: Partial<z.input<typeof adrIn>>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
    const d = adrIn.partial().parse(patch);
    const before = await prisma.adr.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    const { count } = await prisma.adr.updateMany({ where: { id, projectId: ctx.project.id, status: { in: ["DRAFT", "CHANGES_REQUESTED"] } }, data: d });
    if (!count) throw new Error(before.status === "APPROVED" ? `${before.code} is approved and final. Replace it with a new decision instead.` : `${before.code} is in review. Withdraw it to make changes.`);
    const after = await prisma.adr.findUniqueOrThrow({ where: { id } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Adr", entityId: id, summary: `updated ${after.code} · ${after.title}`, ...diff(before as never, after as never) });
    refreshModules(ctx.project.key, "architecture");
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function changeAdrState(projectKey: string, id: string, action: AdrTransition, comment?: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
    await transitionAdr(ctx, id, action, comment);
    refreshModules(ctx.project.key, "architecture");
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deleteAdr(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
    const a = await prisma.adr.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    if (a.status === "APPROVED" || a.status === "IN_REVIEW") throw new Error(`${a.code} is ${a.status === "APPROVED" ? "approved, so it stays on record" : "in review. Withdraw it first"}.`);
    await prisma.$transaction([...cleanupRecord(ctx.project.id, "ADR", id), prisma.adr.delete({ where: { id } })]);
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "Adr", entityId: id, summary: `deleted ${a.code} · ${a.title}`, before: { title: a.title, context: a.context, decision: a.decision, consequences: a.consequences } });
    refreshModules(ctx.project.key, "architecture");
    return { ok: true };
  } catch (e) { return fail(e); }
}
