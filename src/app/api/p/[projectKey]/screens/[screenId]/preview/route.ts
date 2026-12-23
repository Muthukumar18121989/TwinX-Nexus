import { NextResponse } from "next/server";
import sharp from "sharp";
import { prisma } from "@/server/db";
import { AccessError, requireAccess } from "@/server/rbac/access";
import { audit } from "@/server/audit";
import { refreshUx } from "@/server/action";
import { checkFile, putFile, MAX_UPLOAD_BYTES } from "@/server/storage";
import { editableScreen } from "@/features/screens/service";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Upload a screen's preview. The first image fills the current version; each later one starts the next version. */
export async function POST(req: Request, { params }: { params: Promise<{ projectKey: string; screenId: string }> }) {
  const { projectKey, screenId } = await params;
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const screen = await editableScreen(ctx, { id: screenId });
    const form = await req.formData();
    const f = form.get("file");
    if (!(f instanceof File)) throw new Error("Choose an image.");
    if (f.size > MAX_UPLOAD_BYTES) throw new Error(`${f.name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB.`);
    const checked = checkFile(f.name, f.type, Buffer.from(await f.arrayBuffer()));
    if (!checked.mimeType.startsWith("image/")) throw new Error("Previews must be a PNG, JPG, WebP or GIF image.");
    const img = sharp(checked.buffer, { limitInputPixels: 80_000_000 });
    const { width, height, thumb } = await (async () => {
      const m = await img.metadata();
      return { width: m.width, height: m.height, thumb: await img.resize({ width: 640, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer() };
    })().catch(() => { throw new Error(`${f.name} couldn't be read as an image.`); });
    const stored = await putFile(ctx.project.id, f.name, checked);
    const image = {
      storageKey: stored.storageKey, data: stored.data ? new Uint8Array(stored.data) : null, thumb: new Uint8Array(thumb), fileName: f.name, mimeType: checked.mimeType,
      sizeBytes: checked.buffer.length, checksum: checked.checksum, width, height, createdById: ctx.user.id, note: (form.get("note") as string | null)?.trim().slice(0, 500) || null,
    };
    const version = await prisma.$transaction(async (tx) => {
      const current = await tx.screenVersion.findUnique({ where: { screenId_version: { screenId, version: screen.version } }, select: { id: true, storageKey: true } });
      if (current && !current.storageKey) {
        await tx.screenVersion.update({ where: { id: current.id }, data: image, select: { id: true } });
        return screen.version;
      }
      const next = current ? screen.version + 1 : screen.version;
      await tx.screenVersion.create({ data: { ...image, projectId: ctx.project.id, screenId, version: next }, select: { id: true } });
      const { count } = await tx.screen.updateMany({ where: { id: screenId, version: screen.version, designStatus: screen.designStatus }, data: { version: next } });
      if (!count) throw new Error("Someone else just changed this screen. Refresh and try again.");
      return next;
    });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Screen", entityId: screenId, summary: `uploaded the v${version} preview for ${screen.code} · ${screen.name}`, after: { fileName: f.name, sizeBytes: checked.buffer.length, version } });
    refreshUx(ctx.project.key);
    return NextResponse.json({ version });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed." }, { status: e instanceof AccessError ? 403 : 400 });
  }
}
