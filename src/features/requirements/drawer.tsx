"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { EntityType } from "@prisma/client";
import type { JSONContent } from "@tiptap/react";
import { Check, History, Lock, RotateCcw, Send, Undo2, X } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar } from "@/components/ui/avatar";
import { StatusChip, Pill } from "@/components/patterns/status-chip";
import { RichEditor } from "@/components/editor/rich-editor";
import { DrawerSection } from "@/features/shared/section";
import { LinkPicker } from "@/features/shared/link-picker";
import { CommentsThread } from "@/features/shared/comments-thread";
import { formatDate, timeAgo } from "@/lib/utils";
import type { Person } from "@/server/members";
import {
  changeRequirementState, getLinkOptions, getRequirementDetail, setRequirementLinks, updateRequirement,
  type LinkOptions, type RequirementDetail,
} from "./actions";
import type { ReqRow } from "./register";
import { CriteriaEditor } from "./new-dialog";
import { PRIORITY_LABEL, TYPE_LABEL } from "./labels";

type Me = { id: string; name: string | null; email: string; image: string | null };

const TRACE_GROUPS: { key: keyof RequirementDetail["trace"]; label: string; types: EntityType[] }[] = [
  { key: "epics", label: "Epics", types: ["EPIC"] },
  { key: "features", label: "Features", types: ["FEATURE"] },
  { key: "stories", label: "User stories", types: ["USER_STORY"] },
  { key: "screens", label: "UX screens", types: ["SCREEN"] },
  { key: "tasks", label: "Dev tasks", types: ["TASK"] },
  { key: "tests", label: "Tests", types: ["TEST_CASE"] },
  { key: "releases", label: "Deployments", types: ["RELEASE"] },
  { key: "documents", label: "Documents", types: ["DOCUMENT"] },
];

export function RequirementDrawer({
  projectKey, id, row, onClose, people, documents, canEdit, canApprove, me,
}: {
  projectKey: string; id: string | null; row: ReqRow | null; onClose: () => void; people: Person[];
  documents: { id: string; title: string }[]; canEdit: boolean; canApprove: boolean; me: Me;
}) {
  const router = useRouter();
  const [detail, setDetail] = React.useState<RequirementDetail | null>(null);
  const [options, setOptions] = React.useState<LinkOptions | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!id) return;
    try {
      const [d, o] = await Promise.all([getRequirementDetail(projectKey, id), options ? Promise.resolve(options) : getLinkOptions(projectKey)]);
      setDetail(d); setOptions(o); setError(null);
    } catch {
      setError("This requirement couldn’t be loaded. It may have been deleted.");
    }
  }, [id, projectKey, options]);

  // Reload only when a different requirement opens; `load` also changes once link options arrive.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { setDetail(null); setError(null); if (id) void load(); }, [id]);

  const refresh = async () => { await load(); router.refresh(); };

  return (
    <Sheet
      open={!!id}
      onOpenChange={(o) => !o && onClose()}
      width={640}
      title={
        <span className="flex items-center gap-2">
          <span className="font-mono text-[13px] text-fg-muted">{detail?.code ?? row?.code}</span>
          {detail && <StatusChip status={detail.status} />}
          {detail && <Pill>v{detail.version}</Pill>}
          {detail?.lockedAt && <span className="inline-flex items-center gap-1 text-[12px] text-fg-subtle"><Lock className="size-3" /> Locked</span>}
        </span>
      }
      subtitle={detail?.title ?? row?.title}
    >
      {error ? (
        <p className="p-6 text-sm text-fg-muted">{error}</p>
      ) : !detail || !options ? (
        <div className="space-y-3 p-6"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div>
      ) : (
        <Body
          key={`${detail.id}:${detail.version}:${detail.status}`}
          projectKey={projectKey} detail={detail} options={options} people={people} documents={documents}
          canEdit={canEdit} canApprove={canApprove} me={me} onChanged={refresh}
        />
      )}
    </Sheet>
  );
}

function Body({
  projectKey, detail, options, people, documents, canEdit, canApprove, me, onChanged,
}: {
  projectKey: string; detail: RequirementDetail; options: LinkOptions; people: Person[];
  documents: { id: string; title: string }[]; canEdit: boolean; canApprove: boolean; me: Me; onChanged: () => Promise<void>;
}) {
  const editable = canEdit && (detail.status === "DRAFT" || detail.status === "CHANGES_REQUESTED");
  const [title, setTitle] = React.useState(detail.title);
  const [type, setType] = React.useState(detail.type);
  const [priority, setPriority] = React.useState(detail.priority);
  const [ownerId, setOwnerId] = React.useState(detail.ownerId ?? "");
  const [docId, setDocId] = React.useState(detail.sourceDocument?.id ?? "none");
  const [description, setDescription] = React.useState<JSONContent | null>((detail.description as JSONContent | null) ?? null);
  const [criteria, setCriteria] = React.useState<string[]>(detail.acceptanceCriteria.length ? detail.acceptanceCriteria : [""]);
  const [dirty, setDirty] = React.useState(false);
  const [pending, start] = React.useTransition();
  const [changesOpen, setChangesOpen] = React.useState(false);
  const [changesNote, setChangesNote] = React.useState("");
  const touch = <T,>(set: (v: T) => void) => (v: T) => { set(v); setDirty(true); };

  const save = () => start(async () => {
    const r = await updateRequirement(projectKey, detail.id, editable ? {
      title, type: type as never, priority: priority as never, ownerId: ownerId || null, sourceDocumentId: docId === "none" ? null : docId,
      description: description ?? undefined, acceptanceCriteria: criteria.map((c) => c.trim()).filter(Boolean),
    } : { ownerId: ownerId || null });
    if (r.ok) { toast.success("Saved"); setDirty(false); await onChanged(); } else toast.error(r.error);
  });

  const act = (action: Parameters<typeof changeRequirementState>[2], ok: string, comment?: string) => start(async () => {
    if (dirty && editable && action === "submit") {
      const s = await updateRequirement(projectKey, detail.id, {
        title, type: type as never, priority: priority as never, ownerId: ownerId || null, sourceDocumentId: docId === "none" ? null : docId,
        description: description ?? undefined, acceptanceCriteria: criteria.map((c) => c.trim()).filter(Boolean),
      });
      if (!s.ok) return void toast.error(s.error);
    }
    const r = await changeRequirementState(projectKey, detail.id, action, comment);
    if (r.ok) { toast.success(ok); setChangesOpen(false); await onChanged(); } else toast.error(r.error);
  });

  const saveLinks = (types: EntityType[]) => async (ids: string[]) => {
    const t = types[0];
    const r = await setRequirementLinks(projectKey, detail.id, t, ids);
    if (r.ok) { toast.success("Links updated"); await onChanged(); } else toast.error(r.error);
  };

  const canOpenScreens = detail.canOpenScreens;
  const who = (uid: string) => detail.users.find((u) => u.id === uid);

  return (
    <div className="space-y-6 p-6">
      {/* Workflow */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3">
        <span className="mr-auto text-[13px] text-fg-muted">
          {detail.status === "DRAFT" && "Draft. Submit it when it’s ready for the Product Owner."}
          {detail.status === "CHANGES_REQUESTED" && "Changes were requested. Update it and submit again."}
          {detail.status === "IN_REVIEW" && (canApprove ? "Waiting for your review." : "Waiting for the Product Owner’s review.")}
          {detail.status === "APPROVED" && "Approved and locked. Start a new version to change it."}
        </span>
        {canEdit && (detail.status === "DRAFT" || detail.status === "CHANGES_REQUESTED") && (
          <Button size="sm" disabled={pending} onClick={() => act("submit", "Submitted for review")}><Send /> Submit for review</Button>
        )}
        {canEdit && detail.status === "IN_REVIEW" && (
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => act("withdraw", "Moved back to draft")}><Undo2 /> Withdraw</Button>
        )}
        {canApprove && detail.status === "IN_REVIEW" && (
          <>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => setChangesOpen((o) => !o)}><X /> Request changes</Button>
            <Button size="sm" disabled={pending} onClick={() => act("approve", "Approved and locked")}><Check /> Approve</Button>
          </>
        )}
        {canEdit && detail.status === "APPROVED" && (
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => act("reopen", `Started v${detail.version + 1}`)}><RotateCcw /> Start new version</Button>
        )}
      </div>
      {changesOpen && (
        <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3">
          <Label htmlFor="changes-note">What needs to change?</Label>
          <Textarea id="changes-note" value={changesNote} onChange={(e) => setChangesNote(e.target.value)} rows={3} placeholder="Tell the owner what to fix…" />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setChangesOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={pending || !changesNote.trim()} onClick={() => act("changes", "Sent back with your comment", changesNote.trim())}>Send back</Button>
          </div>
        </div>
      )}

      {/* Details */}
      <DrawerSection title="Details">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="rq-edit-title">Title</Label>
            <Input id="rq-edit-title" value={title} disabled={!editable} onChange={(e) => touch(setTitle)(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type"><Select aria-label="Type" size="sm" disabled={!editable} value={type} onValueChange={touch(setType)} options={Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
            <Field label="Priority"><Select aria-label="Priority" size="sm" disabled={!editable} value={priority} onValueChange={touch(setPriority)} options={Object.entries(PRIORITY_LABEL).map(([value, label]) => ({ value, label }))} /></Field>
            <Field label="Owner"><Select aria-label="Owner" size="sm" disabled={!canEdit} value={ownerId} onValueChange={touch(setOwnerId)} placeholder="Unassigned" options={people.map((p) => ({ value: p.id, label: p.name ?? p.email }))} /></Field>
            <Field label="Source document"><Select aria-label="Source document" size="sm" disabled={!editable} value={docId} onValueChange={touch(setDocId)} options={[{ value: "none", label: "None" }, ...documents.map((d) => ({ value: d.id, label: d.title }))]} /></Field>
          </div>
          <p className="text-[12px] text-fg-subtle">Created {formatDate(detail.createdAt, { day: "numeric", month: "short", year: "numeric" })} · Updated {timeAgo(detail.updatedAt)}</p>
        </div>
      </DrawerSection>

      <DrawerSection title="Description">
        {!editable && !detail.description ? <p className="text-[13px] text-fg-subtle">No description.</p> : <RichEditor value={description} onChange={touch(setDescription)} editable={editable} toolbar={editable} placeholder={editable ? "Context, the need, and any constraints…" : "No description."} minHeight={editable ? 120 : 0} />}
      </DrawerSection>

      <DrawerSection title="Acceptance criteria" count={criteria.filter((c) => c.trim()).length}>
        {editable ? (
          <CriteriaEditor value={criteria} onChange={touch(setCriteria)} />
        ) : criteria.filter((c) => c.trim()).length ? (
          <ol className="list-decimal space-y-1 pl-5 text-[13px]">{criteria.filter((c) => c.trim()).map((c, i) => <li key={i}>{c}</li>)}</ol>
        ) : <p className="text-[13px] text-fg-subtle">None yet.</p>}
      </DrawerSection>

      {(editable || (canEdit && dirty && ownerId !== (detail.ownerId ?? ""))) && (
        <div className="sticky bottom-0 -mx-6 flex justify-end gap-2 border-t border-border bg-surface-raised/95 px-6 py-3 backdrop-blur">
          <span className="mr-auto self-center text-[12px] text-fg-subtle">{dirty ? "Unsaved changes" : "All changes saved"}</span>
          <Button size="sm" disabled={!dirty || pending} onClick={save}>{pending ? "Saving…" : "Save changes"}</Button>
        </div>
      )}

      {/* Traceability */}
      <DrawerSection title="Traceability">
        <div className="divide-y divide-border rounded-lg border border-border">
          {TRACE_GROUPS.filter((g) => g.key !== "requirements").map((g) => {
            const items = detail.trace[g.key] as { id: string; code: string; title: string; status: string }[];
            const opts = options[g.types[0] as keyof LinkOptions] ?? [];
            return (
              <div key={g.key} className="px-3 py-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-fg-muted">{g.label} <span className="text-fg-subtle">{items.length}</span></span>
                  {canEdit && <LinkPicker label={g.label} options={opts} selected={items.map((i) => i.id)} onSave={saveLinks(g.types)} />}
                </div>
                {items.length > 0 && (
                  <ul className="mt-1 space-y-1">
                    {items.map((i) => (
                      <li key={i.id} className="flex items-center gap-2 text-[13px]">
                        {i.code !== "DOC" && <span className="font-mono text-[11px] text-fg-subtle">{i.code}</span>}
                        {g.key === "screens" && canOpenScreens ? <Link href={`/p/${projectKey}/ux/screens/${i.code}`} className="min-w-0 flex-1 truncate hover:text-brand hover:underline">{i.title}</Link> : <span className="min-w-0 flex-1 truncate">{i.title}</span>}
                        {i.status && <StatusChip status={i.status} />}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </DrawerSection>

      {/* Approvals and versions */}
      <DrawerSection title="Approval history" count={detail.approvals.length}>
        {detail.approvals.length ? (
          <ol className="space-y-2">
            {detail.approvals.map((a) => {
              const u = who(a.actorId);
              return (
                <li key={a.id} className="flex gap-2 text-[13px]">
                  <Avatar name={u?.name} email={u?.email} image={u?.image} size={20} />
                  <div className="min-w-0">
                    <p><span className="font-medium">{u?.name ?? u?.email ?? "Someone"}</span> moved it to <StatusChip status={a.toState} /> <span className="text-fg-subtle">{timeAgo(a.createdAt)}</span></p>
                    {a.comment && <p className="mt-0.5 text-fg-muted">“{a.comment}”</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : <p className="text-[13px] text-fg-subtle">No reviews yet.</p>}
      </DrawerSection>

      {detail.revisions.length > 0 && (
        <DrawerSection title="Approved versions" count={detail.revisions.length}>
          <ul className="space-y-1.5">
            {detail.revisions.map((r) => (
              <li key={r.version}>
                <details className="group rounded-md border border-border px-3 py-2 text-[13px]">
                  <summary className="flex cursor-pointer list-none items-center gap-2">
                    <History className="size-3.5 text-fg-subtle" />
                    <span className="font-medium">v{r.version}</span>
                    <span className="text-fg-muted">approved by {who(r.approvedById)?.name ?? "the Product Owner"} · {formatDate(r.approvedAt, { day: "numeric", month: "short", year: "numeric" })}</span>
                  </summary>
                  <div className="mt-2 space-y-2 text-fg-muted">
                    <p className="font-medium text-fg">{r.snapshot.title}</p>
                    {r.snapshot.descriptionText && <p className="whitespace-pre-wrap">{r.snapshot.descriptionText}</p>}
                    {r.snapshot.acceptanceCriteria?.length > 0 && <ol className="list-decimal pl-5">{r.snapshot.acceptanceCriteria.map((c, i) => <li key={i}>{c}</li>)}</ol>}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </DrawerSection>
      )}

      <DrawerSection title="Comments" count={detail.comments.length}>
        <CommentsThread projectKey={projectKey} entityType="REQUIREMENT" entityId={detail.id} comments={detail.comments} users={detail.users} me={me} />
      </DrawerSection>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
