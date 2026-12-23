"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FilePlus2, History, Maximize2, Trash2, Upload } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip, Pill } from "@/components/patterns/status-chip";
import { DrawerSection } from "@/features/shared/section";
import { CommentsThread } from "@/features/shared/comments-thread";
import { formatDate, timeAgo } from "@/lib/utils";
import { deleteDocument, getDocumentDetail, setCurrentVersion, updateDocument, type DocumentDetail } from "./actions";
import { ACCEPT, KIND_LABEL, formatBytes, uploadFiles } from "./upload";
import type { DocRow } from "./library";
import { FileIcon } from "./library";

type Me = { id: string; name: string | null; email: string; image: string | null };

export function DocumentDrawer({
  projectKey, id, row, folders, canEdit, me, maxMb, onClose,
}: { projectKey: string; id: string | null; row: DocRow | null; folders: { id: string; name: string }[]; canEdit: boolean; me: Me; maxMb: number; onClose: () => void }) {
  const router = useRouter();
  const [detail, setDetail] = React.useState<DocumentDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    if (!id) return;
    try { setDetail(await getDocumentDetail(projectKey, id)); setError(null); }
    catch { setError("This document couldn’t be loaded. It may have been deleted."); }
  }, [id, projectKey]);
  React.useEffect(() => { setDetail(null); void load(); }, [load]);
  const changed = async () => { router.refresh(); await load(); };

  return (
    <Sheet
      open={!!id}
      onOpenChange={(o) => !o && onClose()}
      width={720}
      title={<span className="flex items-center gap-2">{row && <FileIcon mime={row.mimeType} />}<span className="truncate">{detail?.title ?? row?.title}</span></span>}
      subtitle={row ? `${KIND_LABEL[row.kind] ?? row.kind} · v${row.version} · ${formatBytes(row.sizeBytes)}` : undefined}
    >
      {error ? <p className="p-6 text-sm text-fg-muted">{error}</p>
        : !detail ? <div className="space-y-3 p-6"><Skeleton className="h-72" /><Skeleton className="h-24" /></div>
          : <Body key={`${detail.id}:${detail.currentVerId}:${detail.updatedAt.toString()}`} projectKey={projectKey} d={detail} folders={folders} canEdit={canEdit} me={me} maxMb={maxMb} onChanged={changed} onClose={onClose} />}
    </Sheet>
  );
}

function Body({ projectKey, d, folders, canEdit, me, maxMb, onChanged, onClose }: {
  projectKey: string; d: DocumentDetail; folders: { id: string; name: string }[]; canEdit: boolean; me: Me; maxMb: number; onChanged: () => Promise<void>; onClose: () => void;
}) {
  const current = d.versions.find((v) => v.id === d.currentVerId) ?? d.versions[0];
  const fileUrl = current ? `/api/p/${projectKey}/files/${current.id}` : null;
  const [title, setTitle] = React.useState(d.title);
  const [description, setDescription] = React.useState(d.description ?? "");
  const [kind, setKind] = React.useState(d.kind);
  const [folderId, setFolderId] = React.useState(d.folderId ?? "none");
  const [tags, setTags] = React.useState(d.tags.join(", "));
  const [dirty, setDirty] = React.useState(false);
  const [pending, start] = React.useTransition();
  const [uploading, setUploading] = React.useState(false);
  const verInput = React.useRef<HTMLInputElement>(null);
  const touch = <T,>(set: (v: T) => void) => (v: T) => { set(v); setDirty(true); };
  const who = (uid: string) => d.users.find((u) => u.id === uid);

  const save = () => start(async () => {
    const r = await updateDocument(projectKey, d.id, { title, description, kind: kind as never, folderId: folderId === "none" ? null : folderId, tags: tags.split(",").map((t) => t.trim()).filter(Boolean) });
    if (r.ok) { toast.success("Saved"); setDirty(false); await onChanged(); } else toast.error(r.error);
  });
  const newVersion = async (file?: File) => {
    if (!file) return;
    if (file.size > maxMb * 1048576) return void toast.error(`${file.name} is larger than ${maxMb} MB.`);
    setUploading(true);
    const { created, errors } = await uploadFiles(projectKey, [file], { documentId: d.id });
    setUploading(false);
    if (verInput.current) verInput.current.value = "";
    errors.forEach((e) => toast.error(e));
    if (created.length) { toast.success(`Uploaded v${created[0].version}`); await onChanged(); }
  };

  return (
    <div className="space-y-6 p-6">
      {/* Preview */}
      {current && fileUrl && (
        <div className="overflow-hidden rounded-lg border border-border bg-bg-subtle">
          {current.mimeType === "application/pdf" ? (
            <iframe src={`${fileUrl}#view=FitH`} title={`Preview of ${d.title}`} className="h-[420px] w-full bg-white" />
          ) : current.mimeType.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl} alt={d.title} className="mx-auto max-h-[420px] object-contain" />
          ) : (
            <div className="flex items-center gap-3 p-4 text-[13px] text-fg-muted">
              <FileIcon mime={current.mimeType} className="size-8" />
              <div><p className="font-medium text-fg">{current.fileName}</p><p>No inline preview for this file type. Download it, or read the extracted text below.</p></div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 border-t border-border bg-surface px-3 py-2">
            <span className="mr-auto truncate text-[12px] text-fg-muted">{current.fileName} · v{current.version} · {formatBytes(current.sizeBytes)} · uploaded by {who(current.uploadedById)?.name ?? "someone"} {timeAgo(current.createdAt)}</span>
            {(current.mimeType === "application/pdf" || current.mimeType.startsWith("image/")) && <Button asChild size="sm" variant="ghost" className="h-7"><a href={fileUrl} target="_blank" rel="noreferrer"><Maximize2 /> Open</a></Button>}
            <Button asChild size="sm" variant="secondary" className="h-7"><a href={`${fileUrl}?download=1`}><Download /> Download</a></Button>
          </div>
        </div>
      )}

      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm"><Link href={`/p/${projectKey}/requirements?new=1&doc=${d.id}`}><FilePlus2 /> Create requirement from this</Link></Button>
          <input ref={verInput} type="file" accept={ACCEPT} className="sr-only" aria-label="Choose a new version" onChange={(e) => void newVersion(e.target.files?.[0])} />
          <Button size="sm" variant="secondary" disabled={uploading} onClick={() => verInput.current?.click()}><Upload /> {uploading ? "Uploading…" : "Upload new version"}</Button>
          <Button size="sm" variant="ghost" className="ml-auto text-danger" disabled={pending} onClick={() => {
            if (!window.confirm(`Delete “${d.title}” and all ${d.versions.length} version${d.versions.length === 1 ? "" : "s"}? This can't be undone.`)) return;
            start(async () => { const r = await deleteDocument(projectKey, d.id); if (r.ok) { toast.success("Deleted"); onClose(); await onChanged(); } else toast.error(r.error); });
          }}><Trash2 /> Delete</Button>
        </div>
      )}

      <DrawerSection title="Details">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="doc-title">Title</Label><Input id="doc-title" disabled={!canEdit} value={title} onChange={(e) => touch(setTitle)(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="doc-desc">Description</Label><Textarea id="doc-desc" disabled={!canEdit} rows={2} value={description} onChange={(e) => touch(setDescription)(e.target.value)} placeholder="What this document is and where it came from" /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Type</Label><Select aria-label="Type" size="sm" disabled={!canEdit} value={kind} onValueChange={touch(setKind)} options={Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label }))} /></div>
            <div className="space-y-1.5"><Label>Folder</Label><Select aria-label="Folder" size="sm" disabled={!canEdit} value={folderId} onValueChange={touch(setFolderId)} options={[{ value: "none", label: "Unfiled" }, ...folders.map((f) => ({ value: f.id, label: f.name }))]} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="doc-tags">Tags</Label><Input id="doc-tags" disabled={!canEdit} value={tags} onChange={(e) => touch(setTags)(e.target.value)} placeholder="Comma separated, e.g. alerts, v2, client" /></div>
          <p className="text-[12px] text-fg-subtle">Uploaded by {who(d.uploadedById)?.name ?? "someone"} on {formatDate(d.createdAt, { day: "numeric", month: "short", year: "numeric" })}</p>
          {canEdit && dirty && <div className="flex justify-end"><Button size="sm" disabled={pending} onClick={save}>{pending ? "Saving…" : "Save changes"}</Button></div>}
        </div>
      </DrawerSection>

      <DrawerSection title="Requirements from this document" count={d.requirements.length}>
        {d.requirements.length ? (
          <ul className="space-y-1 text-[13px]">{d.requirements.map((r) => (
            <li key={r.id} className="flex items-center gap-2"><Link href={`/p/${projectKey}/requirements?open=${r.id}`} className="font-mono text-[11px] text-brand hover:underline">{r.code}</Link><span className="flex-1 truncate">{r.title}</span><StatusChip status={r.status} /></li>
          ))}</ul>
        ) : <p className="text-[13px] text-fg-subtle">None yet.</p>}
      </DrawerSection>

      <DrawerSection title="Version history" count={d.versions.length}>
        <ol className="space-y-1.5">
          {d.versions.map((v) => (
            <li key={v.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-[13px]">
              <History className="size-3.5 text-fg-subtle" />
              <span className="font-medium tabular-nums">v{v.version}</span>
              {v.id === current?.id && <Pill tone="brand">Current</Pill>}
              <span className="min-w-0 flex-1 truncate text-fg-muted">{v.fileName} · {formatBytes(v.sizeBytes)} · {who(v.uploadedById)?.name ?? "someone"} · {timeAgo(v.createdAt)}</span>
              <a href={`/api/p/${projectKey}/files/${v.id}?download=1`} className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-fg" aria-label={`Download v${v.version}`}><Download className="size-3.5" /></a>
              {canEdit && v.id !== current?.id && (
                <Button size="sm" variant="ghost" className="h-7" disabled={pending} onClick={() => start(async () => { const r = await setCurrentVersion(projectKey, d.id, v.id); if (r.ok) { toast.success(`v${v.version} is current again`); await onChanged(); } else toast.error(r.error); })}>Make current</Button>
              )}
            </li>
          ))}
        </ol>
      </DrawerSection>

      <DrawerSection title="Extracted text">
        {d.text ? (
          <details className="rounded-md border border-border">
            <summary className="cursor-pointer px-3 py-2 text-[13px] text-fg-muted">{d.textLength.toLocaleString()} characters from v{current?.version}. Show text</summary>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap border-t border-border px-3 py-2 font-sans text-[12px] leading-relaxed text-fg">{d.text}{d.textLength > d.text.length && "\n\n…"}</pre>
          </details>
        ) : <p className="text-[13px] text-fg-subtle">No text could be extracted from this file{current?.mimeType.startsWith("image/") ? " (images aren’t read yet)" : ""}.</p>}
      </DrawerSection>

      <DrawerSection title="Comments" count={d.comments.length}>
        <CommentsThread projectKey={projectKey} entityType="DOCUMENT" entityId={d.id} comments={d.comments} users={d.users} me={me} />
      </DrawerSection>
    </div>
  );
}
