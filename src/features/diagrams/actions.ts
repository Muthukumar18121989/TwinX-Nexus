"use server";

import { z } from "zod";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { fail, refreshModules, type Result } from "@/server/action";
import { isDrawioUrl } from "./drawio";

const diagramIn = z.object({ title: z.string().trim().min(2, "Give the diagram a title").max(120), description: z.string().trim().max(2000), source: z.string().trim().max(50_000, "That diagram is too long.") }).partial();
const checkSource = (kind: string, source: string) => {
  if (kind === "MERMAID" && !source) throw new Error("Write the diagram first.");
  if (kind === "DRAWIO" && !isDrawioUrl(source)) throw new Error("Paste a draw.io link, like https://viewer.diagrams.net/…");
};

/** Mermaid and draw.io diagrams. Image diagrams are uploaded through the route handler. */
export async function createDiagram(projectKey: string, kind: "MERMAID" | "DRAWIO", input: z.input<typeof diagramIn>): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
    z.enum(["MERMAID", "DRAWIO"]).parse(kind);
    const d = diagramIn.required({ title: true, source: true }).parse(input);
    checkSource(kind, d.source);
    const row = await prisma.diagram.create({ data: { projectId: ctx.project.id, kind, title: d.title, source: d.source, description: d.description || null, createdById: ctx.user.id }, select: { id: true, title: true } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "CREATE", entityType: "Diagram", entityId: row.id, summary: `added diagram ${row.title}`, after: { title: row.title, kind } });
    refreshModules(ctx.project.key, "architecture");
    return { ok: true, data: { id: row.id } };
  } catch (e) { return fail(e); }
}

const select = { id: true, title: true, kind: true, description: true, source: true } as const;

export async function updateDiagram(projectKey: string, id: string, patch: z.input<typeof diagramIn>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
    const d = diagramIn.parse(patch);
    const before = await prisma.diagram.findFirstOrThrow({ where: { id, projectId: ctx.project.id }, select });
    if (d.source !== undefined) checkSource(before.kind, d.source);
    const after = await prisma.diagram.update({ where: { id }, data: { ...(d.title !== undefined && { title: d.title }), ...(d.description !== undefined && { description: d.description || null }), ...(d.source !== undefined && before.kind !== "IMAGE" && { source: d.source }) }, select });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Diagram", entityId: id, summary: `updated diagram ${after.title}`, ...diff(before, after) });
    refreshModules(ctx.project.key, "architecture");
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deleteDiagram(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "EDIT");
    const d = await prisma.diagram.findFirstOrThrow({ where: { id, projectId: ctx.project.id }, select });
    await prisma.diagram.delete({ where: { id }, select: { id: true } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "Diagram", entityId: id, summary: `deleted diagram ${d.title}`, before: d });
    refreshModules(ctx.project.key, "architecture");
    return { ok: true };
  } catch (e) { return fail(e); }
}
