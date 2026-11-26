"use server";

import { z } from "zod";
import { requireAccess } from "@/server/rbac/access";
import { projectDb } from "@/server/db";

const schema = z.object({ projectKey: z.string(), table: z.string().max(60), name: z.string().trim().min(1).max(60), shared: z.boolean(), state: z.record(z.string(), z.unknown()) });

/** Saved table views: personal or shared with everyone in the project. */
export async function saveView(input: z.input<typeof schema>) {
  const data = schema.parse(input);
  const ctx = await requireAccess(data.projectKey, null, "VIEW");
  const db = projectDb(ctx.project.id);
  await db.savedView.create({
    data: { projectId: ctx.project.id, ownerId: ctx.user.id, table: data.table, name: data.name, shared: data.shared, state: data.state as object },
  });
}

export async function listViews(projectKey: string, table: string) {
  const ctx = await requireAccess(projectKey, null, "VIEW");
  const db = projectDb(ctx.project.id);
  const views = await db.savedView.findMany({ where: { table, OR: [{ ownerId: ctx.user.id }, { shared: true }] }, orderBy: { createdAt: "asc" } });
  return views.map((v) => ({ id: v.id, name: v.name, shared: v.shared, state: v.state as object, mine: v.ownerId === ctx.user.id }));
}
