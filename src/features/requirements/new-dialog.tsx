"use client";
import * as React from "react";
import { toast } from "sonner";
import type { JSONContent } from "@tiptap/react";
import { Plus, X } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { RichEditor } from "@/components/editor/rich-editor";
import type { Person } from "@/server/members";
import { createRequirement } from "./actions";
import { PRIORITY_LABEL, TYPE_LABEL } from "./labels";

export function NewRequirementDialog({
  open, onOpenChange, projectKey, people, documents, defaultOwner, defaultDoc, onCreated,
}: {
  open: boolean; onOpenChange: (o: boolean) => void; projectKey: string; people: Person[]; documents: { id: string; title: string }[];
  defaultOwner: string; defaultDoc: string | null; onCreated: (id: string) => void;
}) {
  const [title, setTitle] = React.useState("");
  const [type, setType] = React.useState("FUNCTIONAL");
  const [priority, setPriority] = React.useState("SHOULD");
  const [ownerId, setOwnerId] = React.useState(defaultOwner);
  const [docId, setDocId] = React.useState(defaultDoc ?? "none");
  const [description, setDescription] = React.useState<JSONContent | null>(null);
  const [criteria, setCriteria] = React.useState<string[]>([""]);
  const [pending, start] = React.useTransition();

  React.useEffect(() => {
    if (open) { setTitle(""); setType("FUNCTIONAL"); setPriority("SHOULD"); setOwnerId(defaultOwner); setDocId(defaultDoc ?? "none"); setDescription(null); setCriteria([""]); }
  }, [open, defaultOwner, defaultDoc]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New requirement" description="It starts as a draft. Submit it for review when it’s ready." className="max-w-2xl">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await createRequirement(projectKey, {
                title, type: type as never, priority: priority as never, ownerId, sourceDocumentId: docId === "none" ? null : docId,
                description: description ?? undefined, acceptanceCriteria: criteria.map((c) => c.trim()).filter(Boolean),
              });
              if (r.ok) { toast.success(`Created ${r.data!.code}`); onOpenChange(false); onCreated(r.data!.id); }
              else toast.error(r.error);
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="rq-title">Title</Label>
            <Input id="rq-title" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus placeholder="e.g. Operators can acknowledge an alert from the list" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Type</Label><Select aria-label="Type" value={type} onValueChange={setType} options={Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))} /></div>
            <div className="space-y-1.5"><Label>Priority (MoSCoW)</Label><Select aria-label="Priority" value={priority} onValueChange={setPriority} options={Object.entries(PRIORITY_LABEL).map(([value, label]) => ({ value, label }))} /></div>
            <div className="space-y-1.5"><Label>Owner</Label><Select aria-label="Owner" value={ownerId} onValueChange={setOwnerId} options={people.map((p) => ({ value: p.id, label: p.name ?? p.email }))} /></div>
            <div className="space-y-1.5"><Label>Source document</Label><Select aria-label="Source document" value={docId} onValueChange={setDocId} options={[{ value: "none", label: "None" }, ...documents.map((d) => ({ value: d.id, label: d.title }))]} /></div>
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <RichEditor value={description} onChange={setDescription} placeholder="Context, the need, and any constraints…" minHeight={100} />
          </div>
          <CriteriaEditor value={criteria} onChange={setCriteria} />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={pending || title.trim().length < 3}>{pending ? "Creating…" : "Create requirement"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CriteriaEditor({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  return (
    <div className="space-y-1.5">
      <Label>Acceptance criteria</Label>
      <ol className="space-y-1.5">
        {value.map((c, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="w-5 text-right text-[12px] tabular-nums text-fg-subtle">{i + 1}.</span>
            <Input
              value={c}
              disabled={disabled}
              aria-label={`Acceptance criterion ${i + 1}`}
              placeholder="Given … when … then …"
              onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onChange([...value.slice(0, i + 1), "", ...value.slice(i + 1)]); } }}
              className="h-8 text-[13px]"
            />
            {!disabled && (
              <button type="button" className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-fg" aria-label={`Remove criterion ${i + 1}`} onClick={() => onChange(value.length > 1 ? value.filter((_, j) => j !== i) : [""])}>
                <X className="size-3.5" />
              </button>
            )}
          </li>
        ))}
      </ol>
      {!disabled && <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => onChange([...value, ""])}><Plus /> Add criterion</Button>}
    </div>
  );
}
