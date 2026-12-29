import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { AccessError, requireAccess } from "@/server/rbac/access";
import { audit } from "@/server/audit";
import { refreshModules } from "@/server/action";
import { putFile } from "@/server/storage";
import { readImage } from "@/server/storage/image";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Upload an image diagram. With `id` it replaces that diagram's image, otherwise it adds a new diagram. */
export async function POST(req: Request, { params }: { params: Promise<{ projectKey: string }> }) {
  try {
    const ctx = await requireAccess((await params).projectKey, "ARCHITECTURE", "EDIT");
    const form = await req.formData();
    const id = form.get("id"), p = ctx.project.id;
    const current = typeof id === "string" && id ? await prisma.diagram.findFirst({ where: { id, projectId: p, kind: "IMAGE" }, select: { id: true, title: true } }) : null;
    if (id && !current) throw new Error("That diagram isn't in this project.");
    const { name, checked } = await readImage(form.get("file"));
    const title = current?.title ?? (String(form.get("title") ?? "").trim().slice(0, 120) || name.replace(/\.\w+$/, ""));
    const stored = await putFile(p, name, checked);
    const image = { storageKey: stored.storageKey, data: stored.data ? new Uint8Array(stored.data) : null, fileName: name, mimeType: checked.mimeType };
    const row = current
      ? await prisma.diagram.update({ where: { id: current.id }, data: image, select: { id: true } })
      : await prisma.diagram.create({ data: { ...image, projectId: p, kind: "IMAGE", title, description: String(form.get("description") ?? "").trim().slice(0, 2000) || null, createdById: ctx.user.id }, select: { id: true } });
    await audit({ actorId: ctx.user.id, projectId: p, action: current ? "UPDATE" : "CREATE", entityType: "Diagram", entityId: row.id, summary: `${current ? "replaced the image of" : "added"} diagram ${title}`, after: { title, fileName: name } });
    refreshModules(ctx.project.key, "architecture");
    return NextResponse.json({ id: row.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed." }, { status: e instanceof AccessError ? 403 : 400 });
  }
}
