/** Client helper: POST files to the project's upload route. */
export async function uploadFiles(projectKey: string, files: File[], opts: { folderId?: string | null; documentId?: string } = {}) {
  const fd = new FormData();
  files.forEach((f) => fd.append("files", f));
  if (opts.folderId) fd.append("folderId", opts.folderId);
  if (opts.documentId) fd.append("documentId", opts.documentId);
  const res = await fetch(`/api/p/${projectKey}/documents`, { method: "POST", body: fd });
  let body: { created?: { id: string; title: string; version: number }[]; errors?: string[]; error?: string } = {};
  try { body = await res.json(); } catch { body = { error: res.status === 413 ? "That file is too large to upload." : "Upload failed." }; }
  return { created: body.created ?? [], errors: body.errors ?? (body.error ? [body.error] : []) };
}

export const KIND_LABEL: Record<string, string> = { PRD: "PRD", BRD: "BRD", SPEC: "Specification", MEETING_NOTES: "Meeting notes", DESIGN: "Design", OTHER: "Other" };

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

export const ACCEPT = ".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv";
