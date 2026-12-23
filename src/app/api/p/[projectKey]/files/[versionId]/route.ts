import { prisma } from "@/server/db";
import { AccessError, requireAccess } from "@/server/rbac/access";
import { getFileBytes } from "@/server/storage";

export const runtime = "nodejs";

const INLINE = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif", "text/plain", "text/markdown", "text/csv"]);

/** Serves a stored file to project members who can view Requirements. PDFs and images open inline. */
export async function GET(req: Request, { params }: { params: Promise<{ projectKey: string; versionId: string }> }) {
  const { projectKey, versionId } = await params;
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "VIEW");
    const v = await prisma.documentVersion.findFirst({ where: { id: versionId, projectId: ctx.project.id }, select: { id: true, fileName: true, mimeType: true, sizeBytes: true, checksum: true } });
    if (!v) return new Response("Not found", { status: 404 });
    const download = new URL(req.url).searchParams.has("download") || !INLINE.has(v.mimeType);
    const bytes = await getFileBytes(v.id);
    const name = encodeURIComponent(v.fileName);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": v.mimeType.startsWith("text/") ? `${v.mimeType}; charset=utf-8` : v.mimeType,
        "Content-Length": String(bytes.length),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${name}`,
        "Cache-Control": "private, max-age=3600",
        ETag: `"${v.checksum.slice(0, 32)}"`,
        "X-Content-Type-Options": "nosniff",
        // Uploaded files can't run scripts on the app's origin. (Chrome's PDF viewer won't load under a sandbox CSP, and PDFs can't run page scripts anyway.)
        ...(v.mimeType !== "application/pdf" && { "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'" }),
      },
    });
  } catch (e) {
    return new Response(e instanceof AccessError ? "Forbidden" : "Not found", { status: e instanceof AccessError ? 403 : 404 });
  }
}
