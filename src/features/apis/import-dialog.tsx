"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Pill } from "@/components/patterns/status-chip";
import { Field, OptionalSelect } from "@/features/shared/field";
import type { Tone } from "@/lib/status";
import { MethodPill } from "./tracker";

type Row = { key: string; method: string; path: string; description: string | null; match: "NEW" | "CHANGED" | "SAME"; changes: string[]; code: string | null };
type Preview = { title: string; version: string; notes: string[]; missing: number; rows: Row[] };
const MATCH: Record<Row["match"], [string, Tone]> = { NEW: ["New", "success"], CHANGED: ["Changed", "warning"], SAME: ["No change", "neutral"] };

export function ImportDialog({ open, onOpenChange, projectKey, services }: { open: boolean; onOpenChange: (o: boolean) => void; projectKey: string; services: { id: string; name: string }[] }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open && <Body projectKey={projectKey} services={services} onDone={() => onOpenChange(false)} />}</Dialog>;
}

function Body({ projectKey, services, onDone }: { projectKey: string; services: { id: string; name: string }[]; onDone: () => void }) {
  const router = useRouter();
  const [text, setText] = React.useState("");
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [serviceId, setServiceId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const file = React.useRef<HTMLInputElement>(null);

  const post = async <T,>(body: object): Promise<T | null> => {
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/p/${projectKey}/apis/import`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json().catch(() => ({}));
      if (res.ok) return d as T;
      setError(d.error ?? (res.status === 413 ? "This file is too large to import." : "The import failed."));
    } catch { setError("The import failed. Check your connection and try again."); } finally { setBusy(false); }
    return null;
  };
  const check = async (t: string) => {
    const p = await post<Preview>({ text: t });
    if (!p) return;
    setText(t); setPreview(p); setPicked(new Set(p.rows.filter((r) => r.match !== "SAME").map((r) => r.key)));
  };
  const apply = async () => {
    const r = await post<{ created: number; updated: number }>({ text, apply: [...picked], serviceId });
    if (!r) return;
    toast.success([r.created && `${r.created} added`, r.updated && `${r.updated} updated`].filter(Boolean).join(", "));
    router.refresh(); onDone();
  };
  const usable = preview?.rows.filter((r) => r.match !== "SAME") ?? [];
  const toggle = (k: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; });

  return (
    <DialogContent className="max-w-3xl" title="Import from OpenAPI" description={preview ? `${preview.title}${preview.version && ` ${preview.version}`} · ${preview.rows.length} endpoint${preview.rows.length === 1 ? "" : "s"}` : "Upload an OpenAPI 3 or Swagger 2 file, as JSON or YAML. You’ll see what changes before anything is saved."}>
      <div className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger">{error}</p>}
        {!preview ? (
          <>
            <input ref={file} type="file" accept=".json,.yaml,.yml,application/json" className="sr-only" tabIndex={-1} aria-label="Choose an OpenAPI file" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > 3_000_000) return setError("This file is larger than 3 MB."); await check(await f.text()); }} />
            <button type="button" disabled={busy} onClick={() => file.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong bg-bg-subtle px-6 py-8 text-[13px] text-fg-muted hover:border-brand hover:text-fg"><Upload className="size-5" />{busy ? "Reading…" : "Choose a .json or .yaml file"}</button>
            <Field label="Or paste it here" id="oa-text"><Textarea id="oa-text" rows={7} spellCheck={false} className="font-mono text-[12px]" value={text} onChange={(e) => setText(e.target.value)} placeholder={"openapi: 3.1.0\ninfo:\n  title: Asset API"} /></Field>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button disabled={busy || !text.trim()} onClick={() => check(text)}>{busy ? "Reading…" : "Preview"}</Button></div>
          </>
        ) : (
          <>
            <div className="max-h-[46vh] overflow-auto rounded-lg border border-border">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-bg-subtle text-left text-[12px] text-fg-muted"><tr><th className="w-10 px-3 py-2"><Checkbox aria-label="Select every endpoint" disabled={!usable.length} checked={picked.size === 0 ? false : picked.size === usable.length ? true : "indeterminate"} onCheckedChange={(v) => setPicked(new Set(v === true ? usable.map((r) => r.key) : []))} /></th><th className="px-2 py-2 font-medium">Endpoint</th><th className="px-3 py-2 font-medium">Result</th></tr></thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.key} className="border-t border-border">
                      <td className="px-3 py-2"><Checkbox aria-label={`Import ${r.method} ${r.path}`} disabled={r.match === "SAME"} checked={picked.has(r.key)} onCheckedChange={() => toggle(r.key)} /></td>
                      <td className="max-w-0 px-2 py-2"><span className="flex items-center gap-2"><MethodPill method={r.method} /><span className="truncate font-mono text-[12px]">{r.path}</span></span>{r.description && <span className="mt-0.5 block truncate pl-16 text-[12px] text-fg-muted">{r.description}</span>}</td>
                      <td className="w-56 px-3 py-2"><Pill tone={MATCH[r.match][1]}>{MATCH[r.match][0]}</Pill>{r.code && <span className="ml-2 text-[12px] text-fg-muted">{r.code}{r.changes.length > 0 && `: ${r.changes.join(", ")}`}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-1 text-[12px] text-fg-muted">
              <p>Status, owner, tests and environments on existing APIs stay as they are. An approved contract that changes goes back to draft.</p>
              {preview.missing > 0 && <p>{preview.missing} tracked API{preview.missing === 1 ? " isn’t" : "s aren’t"} in this file. {preview.missing === 1 ? "It" : "They"} won’t be touched.</p>}
              {preview.notes.map((n) => <p key={n}>{n}</p>)}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {services.length > 0 && <div className="w-56"><Field label="Service for new APIs"><OptionalSelect label="Service for new APIs" none="No service" value={serviceId} onChange={setServiceId} options={services.map((s) => ({ value: s.id, label: s.name }))} /></Field></div>}
              <div className="ml-auto flex gap-2"><Button variant="ghost" disabled={busy} onClick={() => { setPreview(null); setError(null); }}>Back</Button><Button disabled={busy || !picked.size} onClick={apply}>{busy ? "Importing…" : usable.length ? `Import ${picked.size} endpoint${picked.size === 1 ? "" : "s"}` : "Nothing to import"}</Button></div>
            </div>
          </>
        )}
      </div>
    </DialogContent>
  );
}
