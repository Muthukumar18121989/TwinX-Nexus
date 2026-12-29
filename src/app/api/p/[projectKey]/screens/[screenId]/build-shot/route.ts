import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { AccessError, requireAccess } from "@/server/rbac/access";
import { audit } from "@/server/audit";
import { refreshModules } from "@/server/action";
import { putFile } from "@/server/storage";
import { readImage } from "@/server/storage/image";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Upload a screenshot of the built screen, to compare with the design. */
export async function POST(req: Request, { params }: { params: Promise<{ projectKey: string; screenId: string }> }) {
  const { projectKey, screenId } = await params;
  try {
    const ctx = await requireAccess(projectKey, "FRONTEND", "EDIT");
    const screen = await prisma.screen.findFirst({ where: { id: screenId, projectId: ctx.project.id }, select: { code: true, name: true } });
    if (!screen) throw new Error("That screen isn't in this project.");
    const { name, checked, width, height } = await readImage((await req.formData()).get("file"));
    const stored = await putFile(ctx.project.id, name, checked);
    const shot = await prisma.buildShot.create({
      data: { projectId: ctx.project.id, screenId, storageKey: stored.storageKey, data: stored.data ? new Uint8Array(stored.data) : null, fileName: name, mimeType: checked.mimeType, sizeBytes: checked.buffer.length, width, height, createdById: ctx.user.id },
      select: { id: true },
    });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Screen", entityId: screenId, summary: `uploaded a build screenshot for ${screen.code} · ${screen.name}`, after: { fileName: name, sizeBytes: checked.buffer.length } });
    refreshModules(ctx.project.key, "frontend");
    return NextResponse.json({ id: shot.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed." }, { status: e instanceof AccessError ? 403 : 400 });
  }
}
