"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/server/db";
import { requireAccess } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } =>
  e instanceof z.ZodError ? { ok: false, error: e.issues[0]?.message ?? "Invalid input" } : { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
const refresh = (key: string) => revalidatePath(`/p/${key}/requirements`, "layout");

export async function createFolder(projectKey: string, name: string): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const n = z.string().trim().min(1, "Name the folder").max(80).parse(name);
    if (await prisma.folder.count({ where: { projectId: ctx.project.id, name: { equals: n, mode: "insensitive" } } })) throw new Error(`There's already a folder called “${n}”.`);
    const f = await prisma.folder.create({ data: { projectId: ctx.project.id, name: n } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "CREATE", entityType: "Folder", entityId: f.id, summary: `created folder ${n}` });
    refresh(ctx.project.key);
    return { ok: true, data: { id: f.id } };
  } catch (e) { return fail(e); }
}

export async function renameFolder(projectKey: string, id: string, name: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const n = z.string().trim().min(1, "Name the folder").max(80).parse(name);
    const f = await prisma.folder.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    await prisma.folder.update({ where: { id }, data: { name: n } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Folder", entityId: id, summary: `renamed folder ${f.name} to ${n}`, before: { name: f.name }, after: { name: n } });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Deleting a folder keeps its documents: they move to “Unfiled”. */
export async function deleteFolder(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const f = await prisma.folder.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    await prisma.$transaction([
      prisma.document.updateMany({ where: { folderId: id, projectId: ctx.project.id }, data: { folderId: null } }),
      prisma.folder.updateMany({ where: { parentId: id }, data: { parentId: null } }),
      prisma.folder.delete({ where: { id } }),
    ]);
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "Folder", entityId: id, summary: `deleted folder ${f.name}` });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

const KINDS = ["PRD", "BRD", "SPEC", "MEETING_NOTES", "DESIGN", "OTHER"] as const;
const docPatch = z.object({
  title: z.string().trim().min(1, "Give it a title").max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  kind: z.enum(KINDS).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  folderId: z.string().nullable().optional(),
});

export async function updateDocument(projectKey: string, id: string, patch: z.input<typeof docPatch>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const d = docPatch.parse(patch);
    const before = await prisma.document.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    if (d.folderId && !(await prisma.folder.count({ where: { id: d.folderId, projectId: ctx.project.id } }))) throw new Error("That folder isn't in this project.");
    const after = await prisma.document.update({
      where: { id },
      data: { ...d, ...(d.tags && { tags: [...new Set(d.tags.map((t) => t.toLowerCase()))] }), ...(d.description !== undefined && { description: d.description || null }) },
    });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Document", entityId: id, summary: `updated ${after.title}`, ...diff(before as never, after as never) });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function setCurrentVersion(projectKey: string, id: string, versionId: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const doc = await prisma.document.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    const v = await prisma.documentVersion.findFirstOrThrow({ where: { id: versionId, documentId: id }, select: { id: true, version: true } });
    await prisma.document.update({ where: { id }, data: { currentVerId: v.id } });
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Document", entityId: id, summary: `restored v${v.version} of ${doc.title}`, before: { currentVerId: doc.currentVerId }, after: { currentVerId: v.id } });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deleteDocument(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "REQUIREMENTS", "EDIT");
    const doc = await prisma.document.findFirstOrThrow({ where: { id, projectId: ctx.project.id }, select: { id: true, title: true, _count: { select: { requirements: true } } } });
    if (doc._count.requirements) throw new Error(`${doc.title} is the source of ${doc._count.requirements} requirement${doc._count.requirements === 1 ? "" : "s"}. Change their source first.`);
    await prisma.$transaction([
      prisma.entityLink.deleteMany({ where: { projectId: ctx.project.id, OR: [{ fromType: "DOCUMENT", fromId: id }, { toType: "DOCUMENT", toId: id }] } }),
      prisma.document.delete({ where: { id } }),
    ]);
    // S3 objects are kept (soft retention); DB-stored bytes go with the version rows.
    await audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "DELETE", entityType: "Document", entityId: id, summary: `deleted ${doc.title}` });
    refresh(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function getDocumentDetail(projectKey: string, id: string) {
  const ctx = await requireAccess(projectKey, "REQUIREMENTS", "VIEW");
  const doc = await prisma.document.findFirstOrThrow({
    where: { id, projectId: ctx.project.id },
    select: {
      id: true, title: true, description: true, kind: true, tags: true, folderId: true, currentVerId: true, uploadedById: true, createdAt: true, updatedAt: true,
      versions: { orderBy: { version: "desc" }, select: { id: true, version: true, fileName: true, mimeType: true, sizeBytes: true, uploadedById: true, createdAt: true, extractedText: true } },
      requirements: { select: { id: true, code: true, title: true, status: true }, orderBy: { code: "asc" } },
    },
  });
  const [links, comments] = await Promise.all([
    prisma.entityLink.findMany({ where: { projectId: ctx.project.id, fromType: "REQUIREMENT", toType: "DOCUMENT", toId: id }, select: { fromId: true } }),
    prisma.comment.findMany({ where: { projectId: ctx.project.id, entityType: "DOCUMENT", entityId: id }, orderBy: { createdAt: "asc" } }),
  ]);
  const linkedReqs = await prisma.requirement.findMany({ where: { id: { in: links.map((l) => l.fromId) }, projectId: ctx.project.id }, select: { id: true, code: true, title: true, status: true } });
  const requirements = [...doc.requirements, ...linkedReqs.filter((r) => !doc.requirements.some((x) => x.id === r.id))];
  const userIds = [...new Set([doc.uploadedById, ...doc.versions.map((v) => v.uploadedById), ...comments.map((c) => c.authorId)])];
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true, image: true } });
  const current = doc.versions.find((v) => v.id === doc.currentVerId) ?? doc.versions[0];
  return {
    ...doc,
    versions: doc.versions.map(({ extractedText, ...v }) => ({ ...v, hasText: !!extractedText })),
    text: current?.extractedText?.slice(0, 20000) ?? null,
    textLength: current?.extractedText?.length ?? 0,
    requirements,
    comments: comments.map((c) => ({ id: c.id, authorId: c.authorId, body: c.body, createdAt: c.createdAt })),
    users,
  };
}
export type DocumentDetail = Awaited<ReturnType<typeof getDocumentDetail>>;
