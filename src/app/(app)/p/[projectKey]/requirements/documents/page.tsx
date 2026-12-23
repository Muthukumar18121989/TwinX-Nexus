import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { listViews } from "@/features/views/actions";
import { MAX_UPLOAD_BYTES } from "@/server/storage";
import { DocumentLibrary } from "@/features/documents/library";

export const metadata = { title: "Documents" };

export default async function DocumentsPage({ params, searchParams }: { params: Promise<{ projectKey: string }>; searchParams: Promise<{ open?: string; folder?: string }> }) {
  const { projectKey } = await params;
  const sp = await searchParams;
  const ctx = await requirePageAccess(projectKey, "REQUIREMENTS", "VIEW");
  const p = ctx.project.id;
  const [docs, folders, views] = await Promise.all([
    prisma.document.findMany({
      where: { projectId: p }, orderBy: { updatedAt: "desc" },
      select: {
        id: true, title: true, description: true, kind: true, tags: true, folderId: true, currentVerId: true, uploadedById: true, createdAt: true, updatedAt: true,
        versions: { orderBy: { version: "desc" }, select: { id: true, version: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true, uploadedById: true } },
        _count: { select: { requirements: true } },
      },
    }),
    prisma.folder.findMany({ where: { projectId: p }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    listViews(ctx.project.key, "documents"),
  ]);
  const userIds = [...new Set(docs.flatMap((d) => [d.uploadedById, ...d.versions.map((v) => v.uploadedById)]))];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true, image: true } })).map((u) => [u.id, u]));
  const rows = docs.map((d) => {
    const cur = d.versions.find((v) => v.id === d.currentVerId) ?? d.versions[0];
    const by = users.get(cur?.uploadedById ?? d.uploadedById);
    return {
      id: d.id, title: d.title, description: d.description ?? "", kind: d.kind, tags: d.tags, folderId: d.folderId,
      folder: folders.find((f) => f.id === d.folderId)?.name ?? "Unfiled",
      versionId: cur?.id ?? null, version: cur?.version ?? 0, versions: d.versions.length, fileName: cur?.fileName ?? "", mimeType: cur?.mimeType ?? "", sizeBytes: cur?.sizeBytes ?? 0,
      uploadedBy: by?.name ?? by?.email ?? "Unknown", uploader: by ?? null, uploadedAt: cur?.createdAt ?? d.createdAt, requirements: d._count.requirements,
    };
  });
  return (
    <DocumentLibrary
      projectKey={ctx.project.key}
      rows={rows}
      folders={folders}
      canEdit={atLeast(ctx.access.REQUIREMENTS, "EDIT") && !ctx.project.archivedAt}
      me={{ id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, image: null }}
      savedViews={views}
      maxMb={Math.round(MAX_UPLOAD_BYTES / 1048576)}
      initialOpen={sp.open ?? null}
      initialFolder={sp.folder ?? "all"}
    />
  );
}
