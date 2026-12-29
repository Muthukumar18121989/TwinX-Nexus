import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { readStored } from "@/server/storage";
import { imageError, imageResponse } from "@/server/storage/image";

export const runtime = "nodejs";

/** A diagram's image, for anyone who can view Architecture. Pages add ?v= so a replaced image gets a new address. */
export async function GET(_req: Request, { params }: { params: Promise<{ projectKey: string; diagramId: string }> }) {
  const { projectKey, diagramId } = await params;
  try {
    const ctx = await requireAccess(projectKey, "ARCHITECTURE", "VIEW");
    const d = await prisma.diagram.findFirst({ where: { id: diagramId, projectId: ctx.project.id, kind: "IMAGE", storageKey: { not: null } }, select: { storageKey: true, mimeType: true, data: true } });
    if (!d) return new Response("Not found", { status: 404 });
    return imageResponse(await readStored({ storageKey: d.storageKey!, data: d.data }), d.mimeType!);
  } catch (e) { return imageError(e); }
}
