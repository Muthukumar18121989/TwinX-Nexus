"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { JSONContent } from "@tiptap/react";
import { ArrowLeft, Check, Cloud, CloudOff, Loader2, RotateCcw, Send, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/avatar";
import { StatusChip } from "@/components/patterns/status-chip";
import { RichEditor } from "@/components/editor/rich-editor";
import { timeAgo } from "@/lib/utils";
import { savePrd, setPrdStatus } from "./actions";
import { TEMPLATE_LABEL } from "./list";

type U = { id: string; name: string | null; email: string; image: string | null };
type Doc = { id: string; title: string; template: string; status: string; content: object; updatedAt: Date; authorId: string; updatedById: string | null };
type SaveState = "saved" | "dirty" | "saving" | "error";

export function PrdEditor({ projectKey, doc, users, canEdit, canApprove }: { projectKey: string; doc: Doc; users: U[]; canEdit: boolean; canApprove: boolean }) {
  const router = useRouter();
  const editable = canEdit && (doc.status === "DRAFT" || doc.status === "CHANGES_REQUESTED");
  const [title, setTitle] = React.useState(doc.title);
  const [state, setState] = React.useState<SaveState>("saved");
  const [savedAt, setSavedAt] = React.useState<Date>(doc.updatedAt);
  const [pending, start] = React.useTransition();
  const [changesOpen, setChangesOpen] = React.useState(false);
  const [note, setNote] = React.useState("");
  const latest = React.useRef<{ title?: string; content?: JSONContent }>({});
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const author = users.find((u) => u.id === doc.authorId);
  const editor = users.find((u) => u.id === (doc.updatedById ?? doc.authorId));

  const flush = React.useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const patch = latest.current;
    if (!Object.keys(patch).length) return true;
    latest.current = {};
    setState("saving");
    const r = await savePrd(projectKey, doc.id, patch);
    if (r.ok) { setSavedAt(r.data!.savedAt); setState(Object.keys(latest.current).length ? "dirty" : "saved"); return true; }
    latest.current = { ...patch, ...latest.current };
    setState("error");
    toast.error(r.error);
    return false;
  }, [projectKey, doc.id]);

  const queue = (p: { title?: string; content?: JSONContent }) => {
    latest.current = { ...latest.current, ...p };
    setState("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 1200);
  };

  // Don't lose the last keystrokes when leaving the page.
  React.useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (Object.keys(latest.current).length) { void flush(); e.preventDefault(); } };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); void flush(); };
  }, [flush]);

  const move = (to: "IN_REVIEW" | "APPROVED" | "CHANGES_REQUESTED" | "DRAFT", msg: string, comment?: string) => start(async () => {
    if (!(await flush())) return;
    const r = await setPrdStatus(projectKey, doc.id, to, comment);
    if (r.ok) { toast.success(msg); setChangesOpen(false); router.refresh(); } else toast.error(r.error);
  });

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href={`/p/${projectKey}/requirements/prd`}><ArrowLeft /> All documents</Link></Button>
        <span className="text-[12px] text-fg-subtle">{TEMPLATE_LABEL[doc.template] ?? doc.template}</span>
        <StatusChip status={doc.status} />
        <span className="ml-auto flex items-center gap-1.5 text-[12px] text-fg-muted" aria-live="polite" data-testid="save-state">
          {state === "saving" && <><Loader2 className="size-3.5 animate-spin" /> Saving…</>}
          {state === "dirty" && <><Cloud className="size-3.5" /> Unsaved changes</>}
          {state === "saved" && <><Check className="size-3.5 text-success" /> Saved {timeAgo(savedAt)}</>}
          {state === "error" && <><CloudOff className="size-3.5 text-danger" /> Not saved <button className="underline" onClick={() => void flush()}>Retry</button></>}
        </span>
        {canEdit && (doc.status === "DRAFT" || doc.status === "CHANGES_REQUESTED") && <Button size="sm" disabled={pending} onClick={() => move("IN_REVIEW", "Submitted for review")}><Send /> Submit for review</Button>}
        {canEdit && doc.status === "IN_REVIEW" && <Button size="sm" variant="secondary" disabled={pending} onClick={() => move("DRAFT", "Moved back to draft")}><Undo2 /> Withdraw</Button>}
        {canApprove && doc.status === "IN_REVIEW" && <>
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => setChangesOpen((o) => !o)}><X /> Request changes</Button>
          <Button size="sm" disabled={pending} onClick={() => move("APPROVED", "Approved")}><Check /> Approve</Button>
        </>}
        {canEdit && doc.status === "APPROVED" && <Button size="sm" variant="secondary" disabled={pending} onClick={() => move("DRAFT", "Reopened for editing")}><RotateCcw /> Reopen</Button>}
      </div>
      {changesOpen && (
        <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3">
          <label htmlFor="prd-changes" className="text-sm font-medium">What needs to change?</label>
          <Textarea id="prd-changes" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setChangesOpen(false)}>Cancel</Button><Button size="sm" disabled={!note.trim() || pending} onClick={() => move("CHANGES_REQUESTED", "Sent back", note.trim())}>Send back</Button></div>
        </div>
      )}
      {!editable && canEdit && doc.status !== "DRAFT" && (
        <p className="rounded-md bg-bg-subtle px-3 py-2 text-[13px] text-fg-muted">{doc.status === "APPROVED" ? "Approved documents are locked. Reopen it to make changes." : "In review. Withdraw it to make changes."}</p>
      )}
      <article className="rounded-xl border border-border bg-surface px-8 py-7 shadow-xs">
        <input
          aria-label="Title"
          value={title}
          disabled={!editable}
          onChange={(e) => { setTitle(e.target.value); if (e.target.value.trim().length >= 3) queue({ title: e.target.value }); }}
          className="w-full bg-transparent text-2xl font-semibold tracking-tight outline-none placeholder:text-fg-subtle disabled:opacity-100"
          placeholder="Untitled"
        />
        <p className="mb-5 mt-1 flex items-center gap-2 text-[12px] text-fg-muted">
          {author && <Avatar {...author} size={18} />} {author?.name ?? "Unknown"} · last edited by {editor?.name ?? "Unknown"} {timeAgo(savedAt)}
        </p>
        <RichEditor
          value={doc.content as JSONContent}
          editable={editable}
          toolbar={editable}
          onChange={(c) => queue({ content: c })}
          placeholder="Start writing…"
          minHeight={420}
          className="border-0 bg-transparent shadow-none focus-within:ring-0"
        />
      </article>
    </div>
  );
}
