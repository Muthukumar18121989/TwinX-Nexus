"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { FileImage, FileSpreadsheet, FileText, Folder, FolderPlus, Inbox, Library, MoreHorizontal, Presentation, Trash2, Upload, FolderInput } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DataTable, type SavedViewDef } from "@/components/data-table/data-table";
import { EmptyState } from "@/components/patterns/empty-state";
import { Pill } from "@/components/patterns/status-chip";
import { saveView } from "@/features/views/actions";
import { cn, timeAgo } from "@/lib/utils";
import { createFolder, deleteDocument, deleteFolder, renameFolder, updateDocument } from "./actions";
import { ACCEPT, KIND_LABEL, formatBytes, uploadFiles } from "./upload";
import { DocumentDrawer } from "./drawer";

export type DocRow = {
  id: string; title: string; description: string; kind: string; tags: string[]; folderId: string | null; folder: string;
  versionId: string | null; version: number; versions: number; fileName: string; mimeType: string; sizeBytes: number;
  uploadedBy: string; uploader: { name: string | null; email: string; image: string | null } | null; uploadedAt: Date; requirements: number;
};
type Me = { id: string; name: string | null; email: string; image: string | null };

export function FileIcon({ mime, className }: { mime: string; className?: string }) {
  const Icon = mime.startsWith("image/") ? FileImage : mime.includes("sheet") || mime === "text/csv" ? FileSpreadsheet : mime.includes("presentation") ? Presentation : FileText;
  const tone = mime === "application/pdf" ? "text-danger" : mime.includes("word") ? "text-info" : mime.includes("sheet") || mime === "text/csv" ? "text-success" : mime.includes("presentation") ? "text-warning" : "text-fg-muted";
  return <Icon className={cn("size-4 shrink-0", tone, className)} />;
}

export function DocumentLibrary(props: {
  projectKey: string; rows: DocRow[]; folders: { id: string; name: string }[]; canEdit: boolean; me: Me;
  savedViews: SavedViewDef[]; maxMb: number; initialOpen: string | null; initialFolder: string;
}) {
  const { projectKey, rows, folders, canEdit } = props;
  const router = useRouter();
  const [folder, setFolderState] = React.useState(props.initialFolder);
  const [openId, setOpenId] = React.useState<string | null>(props.initialOpen);
  const [uploading, setUploading] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);

  const sync = (o: string | null, f: string) => {
    const url = new URL(window.location.href);
    if (o) url.searchParams.set("open", o); else url.searchParams.delete("open");
    if (f !== "all") url.searchParams.set("folder", f); else url.searchParams.delete("folder");
    window.history.replaceState(null, "", url);
  };
  const setOpen = (id: string | null) => { setOpenId(id); sync(id, folder); };
  const setFolder = (f: string) => { setFolderState(f); sync(openId, f); };

  const visible = folder === "all" ? rows : folder === "none" ? rows.filter((r) => !r.folderId) : rows.filter((r) => r.folderId === folder);
  const currentFolder = folders.find((f) => f.id === folder);

  const upload = async (files: File[]) => {
    if (!files.length) return;
    const tooBig = files.filter((f) => f.size > props.maxMb * 1048576);
    tooBig.forEach((f) => toast.error(`${f.name} is larger than ${props.maxMb} MB.`));
    const ok = files.filter((f) => f.size <= props.maxMb * 1048576);
    if (!ok.length) return;
    setUploading(ok.length === 1 ? ok[0].name : `${ok.length} files`);
    try {
      const { created, errors } = await uploadFiles(projectKey, ok, { folderId: currentFolder?.id ?? null });
      errors.forEach((e) => toast.error(e));
      if (created.length) {
        toast.success(created.length === 1 ? `Uploaded ${created[0].title}` : `Uploaded ${created.length} files`);
        router.refresh();
        if (created.length === 1) setOpen(created[0].id);
      }
    } finally {
      setUploading(null);
      if (input.current) input.current.value = "";
    }
  };

  const columns = React.useMemo<ColumnDef<DocRow, unknown>[]>(() => [
    {
      accessorKey: "title", header: "Document", size: 340, meta: { label: "Document" },
      cell: ({ row }) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <FileIcon mime={row.original.mimeType} />
          <div className="min-w-0">
            <p className="truncate font-medium">{row.original.title}</p>
            <p className="truncate text-[12px] text-fg-muted">{row.original.fileName}</p>
          </div>
        </div>
      ),
    },
    { accessorKey: "kind", header: "Type", size: 130, meta: { label: "Type", filter: "select", groupLabel: (v) => KIND_LABEL[String(v)] ?? String(v), exportValue: (r) => KIND_LABEL[(r as DocRow).kind], editor: { type: "select", options: Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label })) } }, cell: ({ getValue }) => <span className="text-fg-muted">{KIND_LABEL[getValue() as string] ?? (getValue() as string)}</span> },
    { id: "tags", accessorFn: (r) => r.tags.join(", "), header: "Tags", size: 180, meta: { label: "Tags" }, cell: ({ row }) => <span className="flex flex-wrap gap-1">{row.original.tags.slice(0, 3).map((t) => <Pill key={t}>{t}</Pill>)}{row.original.tags.length > 3 && <span className="text-[12px] text-fg-subtle">+{row.original.tags.length - 3}</span>}</span> },
    { accessorKey: "folder", header: "Folder", size: 140, meta: { label: "Folder", filter: "select" }, cell: ({ getValue }) => <span className="text-fg-muted">{getValue() as string}</span> },
    { accessorKey: "version", header: "Version", size: 90, meta: { label: "Version" }, cell: ({ row }) => <span className="tabular-nums text-fg-muted">v{row.original.version}{row.original.versions > 1 && <span className="text-fg-subtle"> of {row.original.versions}</span>}</span> },
    { accessorKey: "sizeBytes", header: "Size", size: 90, meta: { label: "Size" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{formatBytes(getValue() as number)}</span> },
    { accessorKey: "requirements", header: "Reqs", size: 80, meta: { label: "Requirements from it" }, cell: ({ getValue }) => <span className="tabular-nums text-fg-muted">{getValue() as number}</span> },
    { accessorKey: "uploadedBy", header: "Uploaded by", size: 170, meta: { label: "Uploaded by", filter: "select" }, cell: ({ row }) => <span className="flex items-center gap-2">{row.original.uploader && <Avatar {...row.original.uploader} size={20} />}<span className="truncate">{row.original.uploadedBy}</span></span> },
    { accessorKey: "uploadedAt", header: "Uploaded", size: 110, sortingFn: "datetime", meta: { label: "Uploaded" }, cell: ({ getValue }) => <span className="text-fg-muted">{timeAgo(getValue() as Date)}</span> },
  ], []);

  const newFolder = async () => {
    const name = window.prompt("Folder name");
    if (!name?.trim()) return;
    const r = await createFolder(projectKey, name);
    if (r.ok) { router.refresh(); setFolder(r.data!.id); } else toast.error(r.error);
  };

  return (
    <div
      className="grid gap-6 lg:grid-cols-[220px_1fr]"
      onDragOver={(e) => { if (canEdit && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => { if (!canEdit) return; e.preventDefault(); setDragging(false); void upload([...e.dataTransfer.files]); }}
    >
      <nav aria-label="Folders" className="space-y-0.5">
        <FolderButton active={folder === "all"} icon={<Library />} label="All documents" count={rows.length} onClick={() => setFolder("all")} />
        <FolderButton active={folder === "none"} icon={<Inbox />} label="Unfiled" count={rows.filter((r) => !r.folderId).length} onClick={() => setFolder("none")} />
        <div className="flex items-center justify-between px-2 pb-1 pt-4">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-fg-subtle">Folders</span>
          {canEdit && <button type="button" aria-label="New folder" onClick={newFolder} className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-fg"><FolderPlus className="size-3.5" /></button>}
        </div>
        {folders.length === 0 && <p className="px-2 text-[12px] text-fg-subtle">No folders yet.</p>}
        {folders.map((f) => (
          <div key={f.id} className="group relative">
            <FolderButton active={folder === f.id} icon={<Folder />} label={f.name} count={rows.filter((r) => r.folderId === f.id).length} onClick={() => setFolder(f.id)} />
            {canEdit && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label={`Folder options for ${f.name}`} className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1 text-fg-subtle opacity-0 hover:bg-surface-hover group-hover:opacity-100 focus:opacity-100"><MoreHorizontal className="size-3.5" /></button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={async () => { const n = window.prompt("Rename folder", f.name); if (!n?.trim()) return; const r = await renameFolder(projectKey, f.id, n); if (r.ok) router.refresh(); else toast.error(r.error); }}>Rename</DropdownMenuItem>
                  <DropdownMenuItem className="text-danger" onSelect={async () => { if (!window.confirm(`Delete the folder “${f.name}”? Its documents move to Unfiled.`)) return; const r = await deleteFolder(projectKey, f.id); if (r.ok) { setFolder("all"); router.refresh(); } else toast.error(r.error); }}>Delete folder</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        ))}
      </nav>

      <div className="relative min-w-0 space-y-3">
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-xl border-2 border-dashed border-brand bg-brand-soft/70 text-brand-soft-fg">
            <p className="flex items-center gap-2 font-medium"><Upload className="size-5" /> Drop to upload{currentFolder ? ` to ${currentFolder.name}` : ""}</p>
          </div>
        )}
        <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" aria-label="Choose files to upload" onChange={(e) => void upload([...(e.target.files ?? [])])} />
        <DataTable
          tableKey={`documents-${projectKey}`}
          exportName={`${projectKey}-documents`}
          data={visible}
          columns={columns}
          getRowId={(r) => r.id}
          onRowClick={(r) => setOpen(r.id)}
          canEdit={canEdit}
          onCellEdit={async (row, col, value) => {
            const r = await updateDocument(projectKey, row.id, { [col]: value } as never);
            if (!r.ok) throw new Error(r.error);
            router.refresh();
          }}
          savedViews={props.savedViews}
          onSaveView={async (name, shared, state) => { await saveView({ projectKey, table: "documents", name, shared, state }); router.refresh(); }}
          toolbar={canEdit && (
            <Button size="sm" disabled={!!uploading} onClick={() => input.current?.click()}>
              <Upload /> {uploading ? `Uploading ${uploading}…` : "Upload"}
            </Button>
          )}
          bulkActions={canEdit ? [
            ...folders.map((f) => ({ label: `Move to ${f.name}`, icon: <FolderInput />, run: async (s: DocRow[]) => { for (const d of s) await updateDocument(projectKey, d.id, { folderId: f.id }); toast.success(`Moved ${s.length} to ${f.name}`); router.refresh(); } })),
            { label: "Delete", icon: <Trash2 />, variant: "danger" as const, run: async (s: DocRow[]) => {
              if (!window.confirm(`Delete ${s.length} document${s.length === 1 ? "" : "s"} and all their versions? This can't be undone.`)) return;
              let n = 0;
              for (const d of s) { const r = await deleteDocument(projectKey, d.id); if (r.ok) n++; else toast.error(r.error); }
              if (n) toast.success(`Deleted ${n}`);
              router.refresh();
            } },
          ] : undefined}
          emptyState={
            <EmptyState
              title={folder === "all" ? "No documents yet" : "Nothing in this folder"}
              description={canEdit ? `Drop PDFs, Word, Excel, PowerPoint or images here, up to ${props.maxMb} MB each. Text is extracted so you can search it and turn it into requirements.` : "Documents uploaded by the team will appear here."}
              action={canEdit && <Button onClick={() => input.current?.click()}><Upload /> Upload files</Button>}
            />
          }
        />
        {canEdit && rows.length > 0 && <p className="text-[12px] text-fg-subtle">Drag files anywhere here to upload. PDF, DOCX, XLSX, PPTX, images and text, up to {props.maxMb} MB each.</p>}
      </div>

      <DocumentDrawer
        projectKey={projectKey}
        id={openId}
        row={rows.find((r) => r.id === openId) ?? null}
        folders={folders}
        canEdit={canEdit}
        me={props.me}
        maxMb={props.maxMb}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}

function FolderButton({ active, icon, label, count, onClick }: { active: boolean; icon: React.ReactNode; label: string; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 pr-7 text-left text-[13px] [&_svg]:size-4 [&_svg]:shrink-0", active ? "bg-surface font-medium text-fg shadow-xs ring-1 ring-border" : "text-fg-muted hover:bg-surface-hover hover:text-fg")}
    >
      {icon}<span className="flex-1 truncate">{label}</span><span className="text-[12px] tabular-nums text-fg-subtle">{count}</span>
    </button>
  );
}
