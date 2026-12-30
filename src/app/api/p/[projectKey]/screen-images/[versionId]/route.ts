import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { readStored } from "@/server/storage";
import { imageError, imageResponse } from "@/server/storage/image";

export const runtime = "nodejs";

/** A screen version's preview image (?thumb for the small one), for anyone who can view UX. */
export async function GET(req: Request, { params }: { params: Promise<{ projectKey: string; versionId: string }> }) {
  const { projectKey, versionId } = await params;
  try {
    const ctx = await requireAccess(projectKey, "UX", "VIEW");
    const small = new URL(req.url).searchParams.has("thumb");
    const v = await prisma.screenVersion.findFirst({ where: { id: versionId, projectId: ctx.project.id, storageKey: { not: null } }, select: { storageKey: true, mimeType: true, thumb: small, data: !small } });
    if (!v) return new Response("Not found", { status: 404 });
    const bytes = small && v.thumb ? Buffer.from(v.thumb) : await readStored({ storageKey: v.storageKey!, data: v.data ?? null });
    return imageResponse(bytes, small && v.thumb ? "image/webp" : v.mimeType!);
  } catch (e) {
    return imageError(e);
  }
}
