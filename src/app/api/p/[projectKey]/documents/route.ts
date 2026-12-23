import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db";
import { AccessError, requireAccess } from "@/server/rbac/access";
import { audit } from "@/server/audit";
import { checkFile, putFile, MAX_UPLOAD_BYTES } from "@/server/storage";
import { extractText } from "@/server/extract";

export const runtime = "nodejs";
export const maxDuration = 60;



function guessKind(name: string) {
  const n = name.toLowerCase();
  if (/\bprd\b|product requirement/.test(n)) return "PRD";
  if (/\bbrd\b|business requirement/.test(n)) return "BRD";
  if (/meeting|minutes|notes/.test(n)) return "MEETING_NOTES";
  if (/spec|srs/.test(n)) return "SPEC";
  if (/\.(png|jpe?g|webp|gif)$/.test(n) || /wireframe|mock|design/.test(n)) return "DESIGN";
  return "OTHER";
}

/**
 * Upload one or more files. Each becomes a new document, or, when `documentId` is set,
 * a new version of that document. Files are type-checked by content, not just extension.
 */
export async function POST(req: Request, { params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const form = await req.formData();
    const files = form.getAll("files").filter((f): f is File => f instanceof File);
    if (!files.length) return NextResponse.json({ error: "Choose at least one file." }, { status: 400 });
    const documentId = (form.get("documentId") as string | null) || null;
    const folderId = (form.get("folderId") as string | null) || null;
    if (documentId && files.length > 1) return NextResponse.json({ error: "Upload one file at a time as a new version." }, { status: 400 });
    if (folderId && !(await prisma.folder.count({ where: { id: folderId, projectId: ctx.project.id } }))) return NextResponse.json({ error: "That folder isn't in this project." }, { status: 400 });
    const target = documentId ? await prisma.document.findFirst({ where: { id: documentId, projectId: ctx.project.id }, select: { id: true, title: true } }) : null;
    if (documentId && !target) return NextResponse.json({ error: "That document isn't in this project." }, { status: 404 });

    const created: { id: string; title: string; version: number }[] = [];
    const errors: string[] = [];
    for (const f of files) {
      try {
        if (f.size > MAX_UPLOAD_BYTES) throw new Error(`${f.name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB.`);
        const checked = checkFile(f.name, f.type, Buffer.from(await f.arrayBuffer()));
        const [stored, text] = await Promise.all([putFile(ctx.project.id, f.name, checked), extractText(checked.buffer, checked.mimeType)]);
        const result = await prisma.$transaction(async (tx) => {
          const doc = target ?? await tx.document.create({
            data: { projectId: ctx.project.id, folderId, title: f.name.replace(/\.[^.]+$/, ""), kind: guessKind(f.name), tags: [], uploadedById: ctx.user.id },
            select: { id: true, title: true },
          });
          const last = await tx.documentVersion.aggregate({ where: { documentId: doc.id }, _max: { version: true } });
          const version = (last._max.version ?? 0) + 1;
          const v = await tx.documentVersion.create({
            data: {
              projectId: ctx.project.id, documentId: doc.id, version, storageKey: stored.storageKey, data: stored.data ? new Uint8Array(stored.data) : null, fileName: f.name,
              mimeType: checked.mimeType, sizeBytes: checked.buffer.length, checksum: checked.checksum, extractedText: text || null, scanStatus: "CLEAN", uploadedById: ctx.user.id,
            },
            select: { id: true },
          });
          await tx.document.update({ where: { id: doc.id }, data: { currentVerId: v.id } });
          return { id: doc.id, title: doc.title, version };
        });
        await audit({
          actorId: ctx.user.id, projectId: ctx.project.id, action: target ? "UPDATE" : "CREATE", entityType: "Document", entityId: result.id,
          summary: target ? `uploaded v${result.version} of ${result.title}` : `uploaded ${f.name}`, after: { fileName: f.name, sizeBytes: checked.buffer.length, version: result.version },
        });
        created.push(result);
      } catch (e) {
        errors.push(e instanceof Error ? e.message : `${f.name} couldn't be uploaded.`);
      }
    }
    revalidatePath(`/p/${ctx.project.key}/requirements`, "layout");
    return NextResponse.json({ created, errors }, { status: created.length ? 200 : 400 });
  } catch (e) {
    const status = e instanceof AccessError ? 403 : 500;
    return NextResponse.json({ error: e instanceof Error && status === 403 ? e.message : "Upload failed." }, { status });
  }
}


