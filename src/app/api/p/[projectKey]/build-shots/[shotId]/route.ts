import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { readStored } from "@/server/storage";
import { imageError, imageResponse } from "@/server/storage/image";

export const runtime = "nodejs";

/** A build screenshot, for anyone who can view Frontend. */
export async function GET(_req: Request, { params }: { params: Promise<{ projectKey: string; shotId: string }> }) {
  const { projectKey, shotId } = await params;
  try {
    const ctx = await requireAccess(projectKey, "FRONTEND", "VIEW");
    const s = await prisma.buildShot.findFirst({ where: { id: shotId, projectId: ctx.project.id }, select: { storageKey: true, mimeType: true, data: true } });
    if (!s) return new Response("Not found", { status: 404 });
    return imageResponse(await readStored(s), s.mimeType);
  } catch (e) { return imageError(e); }
}
