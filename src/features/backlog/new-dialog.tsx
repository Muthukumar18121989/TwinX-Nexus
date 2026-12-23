"use client";
import * as React from "react";
import { toast } from "sonner";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { CriteriaEditor } from "@/features/requirements/new-dialog";
import type { Person } from "@/server/members";
import { createBacklogItem, type BacklogKind } from "./actions";
import type { CreateTarget, EpicNode, Me } from "./backlog";

const TITLES: Record<BacklogKind, string> = { EPIC: "New epic", FEATURE: "New feature", USER_STORY: "New user story" };

export function NewBacklogDialog({
  target, onClose, projectKey, epics, people, me, onCreated,
}: { target: CreateTarget; onClose: () => void; projectKey: string; epics: EpicNode[]; people: Person[]; me: Me; onCreated: (kind: BacklogKind, id: string) => void }) {
  const kind = target?.kind ?? "EPIC";
  const features = epics.flatMap((e) => e.features.map((f) => ({ value: f.id, label: `${f.code} · ${f.title}` })));
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [ownerId, setOwnerId] = React.useState(me.id);
  const [parent, setParent] = React.useState("");
  const [asA, setAsA] = React.useState("");
  const [iWant, setIWant] = React.useState("");
  const [soThat, setSoThat] = React.useState("");
  const [points, setPoints] = React.useState("");
  const [criteria, setCriteria] = React.useState<string[]>([""]);
  const [pending, start] = React.useTransition();

  React.useEffect(() => {
    if (!target) return;
    setTitle(""); setDescription(""); setOwnerId(me.id); setAsA(""); setIWant(""); setSoThat(""); setPoints(""); setCriteria([""]);
    setParent(target.parentId ?? (target.kind === "FEATURE" ? epics[0]?.id : features[0]?.value) ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = kind === "EPIC"
        ? await createBacklogItem(projectKey, { kind, data: { title, description, ownerId } })
        : kind === "FEATURE"
          ? await createBacklogItem(projectKey, { kind, data: { epicId: parent, title, description } })
          : await createBacklogItem(projectKey, { kind, data: { featureId: parent, asA, iWant, soThat, points: points === "" ? null : Number(points), acceptanceCriteria: criteria.map((c) => c.trim()).filter(Boolean) } });
      if (r.ok) { onClose(); onCreated(kind, r.data!.id); } else toast.error(r.error);
    });
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={TITLES[kind]} description={kind === "USER_STORY" ? "Write it from the user’s point of view." : "It starts as a draft."} className="max-w-xl">
        <form className="space-y-4" onSubmit={submit}>
          {kind === "FEATURE" && (
            <div className="space-y-1.5"><Label>Epic</Label><Select aria-label="Epic" value={parent} onValueChange={setParent} options={epics.map((e) => ({ value: e.id, label: `${e.code} · ${e.title}` }))} /></div>
          )}
          {kind === "USER_STORY" && (
            <div className="space-y-1.5"><Label>Feature</Label><Select aria-label="Feature" value={parent} onValueChange={setParent} options={features} /></div>
          )}
          {kind !== "USER_STORY" ? (
            <>
              <div className="space-y-1.5"><Label htmlFor="bl-title">Title</Label><Input id="bl-title" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus /></div>
              <div className="space-y-1.5"><Label htmlFor="bl-desc">Description</Label><Textarea id="bl-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="What it covers and why it matters" /></div>
              {kind === "EPIC" && <div className="space-y-1.5"><Label>Owner</Label><Select aria-label="Owner" value={ownerId} onValueChange={setOwnerId} options={people.map((p) => ({ value: p.id, label: p.name ?? p.email }))} /></div>}
            </>
          ) : (
            <>
              <StoryFields asA={asA} iWant={iWant} soThat={soThat} setAsA={setAsA} setIWant={setIWant} setSoThat={setSoThat} autoFocus />
              <div className="w-32 space-y-1.5"><Label htmlFor="bl-points">Story points</Label><Input id="bl-points" type="number" min={0} max={100} value={points} onChange={(e) => setPoints(e.target.value)} /></div>
              <CriteriaEditor value={criteria} onChange={setCriteria} />
            </>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending || ((kind === "FEATURE" || kind === "USER_STORY") && !parent)}>{pending ? "Creating…" : "Create"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function StoryFields({ asA, iWant, soThat, setAsA, setIWant, setSoThat, disabled, autoFocus }: {
  asA: string; iWant: string; soThat: string; setAsA: (v: string) => void; setIWant: (v: string) => void; setSoThat: (v: string) => void; disabled?: boolean; autoFocus?: boolean;
}) {
  const row = (id: string, label: string, v: string, set: (v: string) => void, ph: string, af?: boolean) => (
    <div className="grid grid-cols-[88px_1fr] items-center gap-3">
      <Label htmlFor={id} className="text-fg-muted">{label}</Label>
      <Input id={id} value={v} onChange={(e) => set(e.target.value)} disabled={disabled} placeholder={ph} required autoFocus={af} />
    </div>
  );
  return (
    <div className="space-y-2 rounded-lg border border-border bg-bg-subtle p-3">
      {row("st-as", "As a", asA, setAsA, "plant operator", autoFocus)}
      {row("st-want", "I want", iWant, setIWant, "to acknowledge an alert from the list")}
      {row("st-so", "So that", soThat, setSoThat, "the team knows someone is on it")}
    </div>
  );
}
