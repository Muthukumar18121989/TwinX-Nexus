"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Command } from "cmdk";
import { ArrowDown, ArrowUp, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select } from "@/components/ui/select";
import { Pill } from "@/components/patterns/status-chip";
import { cn, titleCase } from "@/lib/utils";
import { addScreenComponent, moveScreenComponent, removeScreenComponent, updateScreenComponent } from "./actions";
import { COMPONENT_STATES, COMPONENT_TYPES } from "./labels";

export type ScreenComponentView = {
  id: string; componentId: string; base: string; type: string | null; variants: string[]; instanceName: string | null; variant: string | null; states: string[];
  functionality: string | null; validationRules: string | null; dataBinding: string | null; interactions: string | null; targetScreenId: string | null;
};
type ScreenRef = { id: string; code: string; name: string };
const SPEC = [["functionality", "What it does"], ["validationRules", "Validation rules"], ["dataBinding", "API and data"], ["interactions", "Interactions"]] as const;

/** The developer spec: every component on the screen, numbered to match the hotspots on the preview. */
export function ComponentList({ projectKey, screenId, items, library, screens, numbers, editable, active, onSelect }: {
  projectKey: string; screenId: string; items: ScreenComponentView[]; library: { id: string; name: string; category: string | null }[]; screens: ScreenRef[];
  numbers: Map<string, number[]>; editable: boolean; active: string | null; onSelect: (id: string | null) => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const refs = React.useRef(new Map<string, HTMLLIElement>());
  React.useEffect(() => { if (active) refs.current.get(active)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [active]);
  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => start(async () => { const r = await fn(); if (r.ok) router.refresh(); else toast.error(r.error); });

  return (
    <div className="space-y-3">
      {editable && <AddComponent library={library} disabled={pending} onPick={(pick) => start(async () => { const r = await addScreenComponent(projectKey, screenId, pick); if (!r.ok) return void toast.error(r.error); onSelect(r.data!.id); setEditing(r.data!.id); router.refresh(); })} />}
      {!items.length && <p className="rounded-lg border border-dashed border-border-strong px-4 py-8 text-center text-[13px] text-fg-muted">{editable ? "No components yet. Add the buttons, inputs and tables a developer needs to build." : "No components listed yet."}</p>}
      <ul className="space-y-2">
        {items.map((c, i) => {
          const open = active === c.id;
          const name = c.instanceName || c.base;
          const target = screens.find((s) => s.id === c.targetScreenId);
          return (
            <li key={c.id} ref={(el) => { if (el) refs.current.set(c.id, el); else refs.current.delete(c.id); }} data-component={name} className={cn("scroll-mt-4 rounded-lg border bg-surface transition-colors", open ? "border-brand/60 shadow-sm" : "border-border")}>
              <button type="button" aria-expanded={open} onClick={() => { onSelect(open ? null : c.id); setEditing(null); }} className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
                <ChevronRight className={cn("size-4 shrink-0 text-fg-subtle transition-transform", open && "rotate-90")} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{name}</span><span className="block truncate text-[12px] text-fg-muted">{[c.instanceName && c.base, c.type, c.variant].filter(Boolean).join(" · ") || "Component"}</span></span>
                {numbers.get(c.id)?.map((n) => <span key={n} className="flex size-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-soft-fg" title={`Annotation ${n}`}>{n}</span>)}
              </button>
              {open && (editing === c.id && editable ? (
                <SpecForm c={c} screens={screens.filter((s) => s.id !== screenId)} pending={pending} onCancel={() => setEditing(null)}
                  onSave={(patch) => start(async () => { const r = await updateScreenComponent(projectKey, c.id, patch); if (!r.ok) return void toast.error(r.error); toast.success("Saved"); setEditing(null); router.refresh(); })} />
              ) : (
                <div className="space-y-3 border-t border-border px-3 py-3 text-[13px]">
                  <div className="flex flex-wrap gap-1">{c.states.map((s) => <Pill key={s}>{titleCase(s)}</Pill>)}</div>
                  {SPEC.map(([k, label]) => c[k] && <div key={k}><p className="text-[12px] font-medium text-fg-muted">{label}</p><p className={cn("whitespace-pre-wrap", k === "dataBinding" && "font-mono text-[12px]")}>{c[k]}</p></div>)}
                  {target && <div><p className="text-[12px] font-medium text-fg-muted">Goes to</p><Link href={`/p/${projectKey}/ux/screens/${target.code}`} className="text-brand hover:underline">{target.code} · {target.name}</Link></div>}
                  {!SPEC.some(([k]) => c[k]) && <p className="text-fg-subtle">No behaviour described yet.</p>}
                  {editable && (
                    <div className="flex items-center gap-1 border-t border-border pt-2">
                      <Button size="sm" variant="secondary" onClick={() => setEditing(c.id)}><Pencil /> Edit</Button>
                      <Button size="icon" variant="ghost" aria-label={`Move ${name} up`} disabled={pending || i === 0} onClick={() => act(() => moveScreenComponent(projectKey, c.id, -1))}><ArrowUp /></Button>
                      <Button size="icon" variant="ghost" aria-label={`Move ${name} down`} disabled={pending || i === items.length - 1} onClick={() => act(() => moveScreenComponent(projectKey, c.id, 1))}><ArrowDown /></Button>
                      <Button size="icon" variant="ghost" className="ml-auto" aria-label={`Remove ${name}`} disabled={pending} onClick={() => { if (window.confirm(`Remove ${name} from this screen? Its notes here are deleted; the library component stays.`)) act(() => removeScreenComponent(projectKey, c.id)); }}><Trash2 /></Button>
                    </div>
                  )}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SpecForm({ c, screens, pending, onSave, onCancel }: { c: ScreenComponentView; screens: ScreenRef[]; pending: boolean; onSave: (p: Parameters<typeof updateScreenComponent>[2]) => void; onCancel: () => void }) {
  const [f, setF] = React.useState({
    instanceName: c.instanceName ?? "", variant: c.variant ?? "", states: c.states, targetScreenId: c.targetScreenId ?? "none",
    functionality: c.functionality ?? "", validationRules: c.validationRules ?? "", dataBinding: c.dataBinding ?? "", interactions: c.interactions ?? "",
  });
  const id = React.useId();
  return (
    <form className="space-y-3 border-t border-border px-3 py-3" onSubmit={(e) => { e.preventDefault(); onSave({ ...f, states: f.states as never, targetScreenId: f.targetScreenId === "none" ? null : f.targetScreenId }); }}>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1"><Label htmlFor={`${id}n`}>Name on this screen</Label><Input id={`${id}n`} className="h-8 text-[13px]" value={f.instanceName} placeholder={c.base} onChange={(e) => setF({ ...f, instanceName: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor={`${id}v`}>Variant</Label><Input id={`${id}v`} list={`${id}vl`} className="h-8 text-[13px]" value={f.variant} onChange={(e) => setF({ ...f, variant: e.target.value })} /><datalist id={`${id}vl`}>{c.variants.map((v) => <option key={v} value={v} />)}</datalist></div>
      </div>
      <StatePicker value={f.states} onChange={(states) => setF({ ...f, states })} />
      {SPEC.map(([k, label]) => <div key={k} className="space-y-1"><Label htmlFor={id + k}>{label}</Label><Textarea id={id + k} className="min-h-14 text-[13px]" rows={2} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>)}
      <div className="space-y-1"><Label>Goes to screen</Label><Select aria-label="Goes to screen" size="sm" value={f.targetScreenId} onValueChange={(targetScreenId) => setF({ ...f, targetScreenId })} options={[{ value: "none", label: "Nowhere" }, ...screens.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))]} /></div>
      <div className="flex justify-end gap-2"><Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button><Button size="sm" type="submit" disabled={pending}>{pending ? "Saving…" : "Save component"}</Button></div>
    </form>
  );
}

export function StatePicker({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled} className="space-y-1.5">
      <legend className="text-[13px] font-medium">States to build</legend>
      <div className="flex flex-wrap gap-1.5">
        {COMPONENT_STATES.map((s) => {
          const on = value.includes(s);
          return <button key={s} type="button" aria-pressed={on} onClick={() => onChange(COMPONENT_STATES.filter((x) => (x === s ? !on : value.includes(x))))} className={cn("rounded-full border px-2.5 py-0.5 text-[12px] font-medium disabled:opacity-60", on ? "border-brand bg-brand-soft text-brand-soft-fg" : "border-border text-fg-muted hover:border-border-strong")}>{titleCase(s)}</button>;
        })}
      </div>
    </fieldset>
  );
}

function AddComponent({ library, onPick, disabled }: { library: { id: string; name: string; category: string | null }[]; onPick: (p: { componentId: string } | { newName: string; type: string }) => void; disabled: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [type, setType] = React.useState<string>(COMPONENT_TYPES[0]);
  const pick = (p: Parameters<typeof onPick>[0]) => { setOpen(false); setQ(""); onPick(p); };
  const isNew = q.trim().length > 1 && !library.some((c) => c.name.toLowerCase() === q.trim().toLowerCase());
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button size="sm" variant="secondary" className="w-full" disabled={disabled}><Plus /> Add component</Button></PopoverTrigger>
      <PopoverContent className="w-80">
        <Command loop>
          <Command.Input value={q} onValueChange={setQ} placeholder="Find in the library, or name a new one…" className="h-10 w-full border-b border-border bg-transparent px-3 text-[13px] outline-none placeholder:text-fg-subtle" />
          <Command.List className="max-h-64 overflow-y-auto p-1">
            {!isNew && <Command.Empty className="px-3 py-6 text-center text-[13px] text-fg-muted">Type a name to add the first component.</Command.Empty>}
            {library.map((c) => <Command.Item key={c.id} value={c.name} onSelect={() => pick({ componentId: c.id })} className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-[13px] data-[selected=true]:bg-surface-hover">{c.name}<span className="text-[11px] text-fg-subtle">{c.category}</span></Command.Item>)}
          </Command.List>
        </Command>
        {isNew && (
          <div className="flex items-center gap-2 border-t border-border p-2">
            <Select aria-label="Type of new component" size="sm" className="w-32" value={type} onValueChange={setType} options={COMPONENT_TYPES.map((t) => ({ value: t, label: t }))} />
            <Button size="sm" className="min-w-0 flex-1" onClick={() => pick({ newName: q.trim(), type })}><Plus /><span className="truncate">Create “{q.trim()}”</span></Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
