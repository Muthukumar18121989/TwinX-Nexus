"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Plus, RotateCcw, Send, Trash2, Undo2, X } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar } from "@/components/ui/avatar";
import { StatusChip } from "@/components/patterns/status-chip";
import { DrawerSection } from "@/features/shared/section";
import { LinkPicker } from "@/features/shared/link-picker";
import { CommentsThread } from "@/features/shared/comments-thread";
import { CriteriaEditor } from "@/features/requirements/new-dialog";
import { timeAgo } from "@/lib/utils";
import type { Person } from "@/server/members";
import { deleteBacklogItem, getBacklogDetail, setBacklogRequirements, setBacklogStatus, updateBacklogItem, type BacklogDetail, type BacklogKind } from "./actions";
import type { CreateTarget, EpicNode, FeatureNode, Me, StoryNode } from "./backlog";
import { StoryFields } from "./new-dialog";

const KIND_LABEL: Record<BacklogKind, string> = { EPIC: "Epic", FEATURE: "Feature", USER_STORY: "User story" };

export function BacklogDrawer({
  projectKey, open, onClose, epics, requirementOptions, people, canEdit, canApprove, me, onCreate,
}: {
  projectKey: string; open: { kind: BacklogKind; id: string } | null; onClose: () => void; epics: EpicNode[];
  requirementOptions: { id: string; label: string }[]; people: Person[]; canEdit: boolean; canApprove: boolean; me: Me; onCreate: (t: CreateTarget) => void;
}) {
  const router = useRouter();
  const [detail, setDetail] = React.useState<BacklogDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const features = epics.flatMap((e) => e.features);
  const stories = features.flatMap((f) => f.stories);
  const item: EpicNode | FeatureNode | StoryNode | undefined = !open ? undefined
    : open.kind === "EPIC" ? epics.find((e) => e.id === open.id) : open.kind === "FEATURE" ? features.find((f) => f.id === open.id) : stories.find((s) => s.id === open.id);

  const load = React.useCallback(async () => {
    if (!open) return;
    try { setDetail(await getBacklogDetail(projectKey, open.kind, open.id)); setError(null); }
    catch { setError("This item couldn’t be loaded. It may have been deleted."); }
  }, [open, projectKey]);
  React.useEffect(() => { setDetail(null); void load(); }, [load]);
  const changed = async () => { router.refresh(); await load(); };

  const title = item ? ("title" in item ? item.title : `I want ${item.iWant}`) : "";
  return (
    <Sheet
      open={!!open}
      onOpenChange={(o) => !o && onClose()}
      width={600}
      title={<span className="flex items-center gap-2"><span className="text-[12px] font-medium uppercase tracking-wide text-fg-subtle">{open && KIND_LABEL[open.kind]}</span><span className="font-mono text-[13px] text-fg-muted">{item?.code}</span>{item && <StatusChip status={item.status} />}</span>}
      subtitle={title}
    >
      {error || (open && !item) ? <p className="p-6 text-sm text-fg-muted">{error ?? "This item no longer exists."}</p>
        : !detail || !item || !open ? <div className="space-y-3 p-6"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div>
          : <Body key={`${item.id}:${item.status}`} projectKey={projectKey} kind={open.kind} item={item} detail={detail} epics={epics} requirementOptions={requirementOptions} people={people} canEdit={canEdit} canApprove={canApprove} me={me} onChanged={changed} onClose={onClose} onCreate={onCreate} />}
    </Sheet>
  );
}

function Body({
  projectKey, kind, item, detail, epics, requirementOptions, people, canEdit, canApprove, me, onChanged, onClose, onCreate,
}: {
  projectKey: string; kind: BacklogKind; item: EpicNode | FeatureNode | StoryNode; detail: BacklogDetail; epics: EpicNode[];
  requirementOptions: { id: string; label: string }[]; people: Person[]; canEdit: boolean; canApprove: boolean; me: Me;
  onChanged: () => Promise<void>; onClose: () => void; onCreate: (t: CreateTarget) => void;
}) {
  const editable = canEdit && (item.status === "DRAFT" || item.status === "CHANGES_REQUESTED");
  const [f, setF] = React.useState<Record<string, unknown>>(() => ({ ...item }));
  const [dirty, setDirty] = React.useState(false);
  const [pending, start] = React.useTransition();
  const [changesOpen, setChangesOpen] = React.useState(false);
  const [note, setNote] = React.useState("");
  const set = (k: string) => (v: unknown) => { setF((x) => ({ ...x, [k]: v })); setDirty(true); };
  const str = (k: string) => (f[k] as string | null) ?? "";

  const patch = () => kind === "EPIC" ? { title: f.title, description: f.description, ownerId: f.ownerId }
    : kind === "FEATURE" ? { title: f.title, description: f.description, epicId: f.epicId }
      : { asA: f.asA, iWant: f.iWant, soThat: f.soThat, featureId: f.featureId, points: f.points === "" || f.points == null ? null : Number(f.points), acceptanceCriteria: ((f.acceptanceCriteria as string[]) ?? []).map((c) => c.trim()).filter(Boolean) };

  const save = () => start(async () => {
    const r = await updateBacklogItem(projectKey, kind, item.id, patch());
    if (r.ok) { toast.success("Saved"); setDirty(false); await onChanged(); } else toast.error(r.error);
  });
  const move = (to: "IN_REVIEW" | "APPROVED" | "CHANGES_REQUESTED" | "DRAFT", msg: string, comment?: string) => start(async () => {
    if (dirty && editable) { const s = await updateBacklogItem(projectKey, kind, item.id, patch()); if (!s.ok) return void toast.error(s.error); }
    const r = await setBacklogStatus(projectKey, kind, item.id, to, comment);
    if (r.ok) { toast.success(msg); await onChanged(); } else toast.error(r.error);
  });
  const remove = () => {
    const children = kind === "EPIC" ? (item as EpicNode).features.length : kind === "FEATURE" ? (item as FeatureNode).stories.length : 0;
    if (!window.confirm(`Delete ${item.code}?${children ? ` Its ${children} ${kind === "EPIC" ? "feature(s) and their stories" : "story(ies)"} will be deleted too.` : ""} This can't be undone.`)) return;
    start(async () => {
      const r = await deleteBacklogItem(projectKey, kind, item.id);
      if (r.ok) { toast.success(`Deleted ${item.code}`); onClose(); await onChanged(); } else toast.error(r.error);
    });
  };
  const who = (id: string) => detail.users.find((u) => u.id === id);
  const linkedReqIds = detail.requirements.map((r) => r.id);

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3">
        <span className="mr-auto text-[13px] text-fg-muted">
          {item.status === "DRAFT" && "Draft."}{item.status === "CHANGES_REQUESTED" && "Changes were requested."}
          {item.status === "IN_REVIEW" && "In review."}{item.status === "APPROVED" && "Approved."}
        </span>
        {canEdit && item.status === "DRAFT" && <Button size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={remove}><Trash2 /> Delete</Button>}
        {canEdit && (item.status === "DRAFT" || item.status === "CHANGES_REQUESTED") && <Button size="sm" disabled={pending} onClick={() => move("IN_REVIEW", "Submitted for review")}><Send /> Submit for review</Button>}
        {canEdit && item.status === "IN_REVIEW" && <Button size="sm" variant="secondary" disabled={pending} onClick={() => move("DRAFT", "Moved back to draft")}><Undo2 /> Withdraw</Button>}
        {canApprove && item.status === "IN_REVIEW" && <>
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => setChangesOpen((o) => !o)}><X /> Request changes</Button>
          <Button size="sm" disabled={pending} onClick={() => move("APPROVED", "Approved")}><Check /> Approve</Button>
        </>}
        {canEdit && item.status === "APPROVED" && <Button size="sm" variant="secondary" disabled={pending} onClick={() => move("DRAFT", "Reopened as draft")}><RotateCcw /> Reopen</Button>}
      </div>
      {changesOpen && (
        <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3">
          <Label htmlFor="bl-changes">What needs to change?</Label>
          <Textarea id="bl-changes" value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setChangesOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={pending || !note.trim()} onClick={() => move("CHANGES_REQUESTED", "Sent back", note.trim())}>Send back</Button>
          </div>
        </div>
      )}

      <DrawerSection title="Details">
        <div className="space-y-3">
          {kind === "USER_STORY" ? (
            <>
              <StoryFields asA={str("asA")} iWant={str("iWant")} soThat={str("soThat")} setAsA={set("asA")} setIWant={set("iWant")} setSoThat={set("soThat")} disabled={!editable} />
              <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                <div className="space-y-1.5"><Label>Feature</Label><Select aria-label="Feature" size="sm" disabled={!editable} value={str("featureId")} onValueChange={set("featureId")} options={epics.flatMap((e) => e.features.map((x) => ({ value: x.id, label: `${x.code} · ${x.title}` })))} /></div>
                <div className="space-y-1.5"><Label htmlFor="bl-pts">Points</Label><Input id="bl-pts" type="number" min={0} max={100} disabled={!editable} value={String(f.points ?? "")} onChange={(e) => set("points")(e.target.value)} className="h-8" /></div>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5"><Label htmlFor="bl-t">Title</Label><Input id="bl-t" disabled={!editable} value={str("title")} onChange={(e) => set("title")(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="bl-d">Description</Label><Textarea id="bl-d" disabled={!editable} rows={3} value={str("description")} onChange={(e) => set("description")(e.target.value)} /></div>
              {kind === "EPIC" && <div className="space-y-1.5"><Label>Owner</Label><Select aria-label="Owner" size="sm" disabled={!editable} value={str("ownerId")} placeholder="Unassigned" onValueChange={set("ownerId")} options={people.map((p) => ({ value: p.id, label: p.name ?? p.email }))} /></div>}
              {kind === "FEATURE" && <div className="space-y-1.5"><Label>Epic</Label><Select aria-label="Epic" size="sm" disabled={!editable} value={str("epicId")} onValueChange={set("epicId")} options={epics.map((e) => ({ value: e.id, label: `${e.code} · ${e.title}` }))} /></div>}
            </>
          )}
        </div>
      </DrawerSection>

      {kind === "USER_STORY" && (
        <DrawerSection title="Acceptance criteria" count={(f.acceptanceCriteria as string[]).filter((c) => c.trim()).length}>
          {editable ? <CriteriaEditor value={(f.acceptanceCriteria as string[]).length ? (f.acceptanceCriteria as string[]) : [""]} onChange={set("acceptanceCriteria")} />
            : (f.acceptanceCriteria as string[]).length ? <ol className="list-decimal space-y-1 pl-5 text-[13px]">{(f.acceptanceCriteria as string[]).map((c, i) => <li key={i}>{c}</li>)}</ol>
              : <p className="text-[13px] text-fg-subtle">None yet.</p>}
        </DrawerSection>
      )}

      {editable && (
        <div className="sticky bottom-0 -mx-6 flex justify-end gap-2 border-t border-border bg-surface-raised/95 px-6 py-3 backdrop-blur">
          <span className="mr-auto self-center text-[12px] text-fg-subtle">{dirty ? "Unsaved changes" : "All changes saved"}</span>
          <Button size="sm" disabled={!dirty || pending} onClick={save}>{pending ? "Saving…" : "Save changes"}</Button>
        </div>
      )}

      {kind === "EPIC" && (
        <DrawerSection title="Features" count={(item as EpicNode).features.length} actions={canEdit && <Button size="sm" variant="ghost" className="h-7" onClick={() => onCreate({ kind: "FEATURE", parentId: item.id })}><Plus /> Feature</Button>}>
          <ul className="space-y-1 text-[13px]">{(item as EpicNode).features.map((x) => <li key={x.id} className="flex items-center gap-2"><span className="font-mono text-[11px] text-fg-subtle">{x.code}</span><span className="flex-1 truncate">{x.title}</span><span className="text-[12px] text-fg-muted">{x.stories.length} stories</span></li>)}</ul>
        </DrawerSection>
      )}
      {kind === "FEATURE" && (
        <DrawerSection title="User stories" count={(item as FeatureNode).stories.length} actions={canEdit && <Button size="sm" variant="ghost" className="h-7" onClick={() => onCreate({ kind: "USER_STORY", parentId: item.id })}><Plus /> Story</Button>}>
          <ul className="space-y-1 text-[13px]">{(item as FeatureNode).stories.map((x) => <li key={x.id} className="flex items-center gap-2"><span className="font-mono text-[11px] text-fg-subtle">{x.code}</span><span className="flex-1 truncate">I want {x.iWant}</span><StatusChip status={x.status} /></li>)}</ul>
        </DrawerSection>
      )}

      <DrawerSection title="Requirements" count={detail.requirements.length} actions={canEdit && <LinkPicker label="Requirements" options={requirementOptions} selected={linkedReqIds} onSave={async (ids) => { const r = await setBacklogRequirements(projectKey, kind, item.id, ids); if (r.ok) { toast.success("Links updated"); await onChanged(); } else toast.error(r.error); }} />}>
        {detail.requirements.length ? (
          <ul className="space-y-1 text-[13px]">{detail.requirements.map((r) => <li key={r.id} className="flex items-center gap-2"><a href={`/p/${projectKey}/requirements?open=${r.id}`} className="font-mono text-[11px] text-brand hover:underline">{r.code}</a><span className="flex-1 truncate">{r.title}</span><StatusChip status={r.status} /></li>)}</ul>
        ) : <p className="text-[13px] text-fg-subtle">Not linked to a requirement yet.</p>}
      </DrawerSection>

      {detail.screens.length > 0 && (
        <DrawerSection title="UX screens" count={detail.screens.length}>
          <ul className="space-y-1 text-[13px]">{detail.screens.map((s) => <li key={s.id} className="flex items-center gap-2"><span className="font-mono text-[11px] text-fg-subtle">{s.code}</span><span className="flex-1 truncate">{s.title}</span><StatusChip status={s.status} /></li>)}</ul>
        </DrawerSection>
      )}

      <DrawerSection title="Review history" count={detail.approvals.length}>
        {detail.approvals.length ? (
          <ol className="space-y-2">{detail.approvals.map((a) => { const u = who(a.actorId); return (
            <li key={a.id} className="flex gap-2 text-[13px]"><Avatar name={u?.name} email={u?.email} image={u?.image} size={20} />
              <div><p><span className="font-medium">{u?.name ?? "Someone"}</span> moved it to <StatusChip status={a.toState} /> <span className="text-fg-subtle">{timeAgo(a.createdAt)}</span></p>{a.comment && <p className="text-fg-muted">“{a.comment}”</p>}</div>
            </li>); })}</ol>
        ) : <p className="text-[13px] text-fg-subtle">No reviews yet.</p>}
      </DrawerSection>

      <DrawerSection title="Comments" count={detail.comments.length}>
        <CommentsThread projectKey={projectKey} entityType={kind} entityId={item.id} comments={detail.comments} users={detail.users} me={me} />
      </DrawerSection>
    </div>
  );
}
