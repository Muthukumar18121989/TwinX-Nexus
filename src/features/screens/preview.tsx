"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Frame, ImageIcon, SquareDashedMousePointer, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Segmented } from "@/components/ui/tabs";
import { figmaEmbedUrl } from "@/lib/figma";
import { cn } from "@/lib/utils";
import { createHotspot, deleteHotspot, updateHotspot } from "./actions";

export type HotspotView = { id: string; x: number; y: number; w: number; h: number; note: string | null; screenComponentId: string | null };
type Box = { x: number; y: number; w: number; h: number };
type Img = { id: string; version: number; width: number | null; height: number | null };

const clamp = (n: number) => Math.min(100, Math.max(0, n));
const boxStyle = (b: Box): React.CSSProperties => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });

/** The design itself: image with numbered hotspots, or the live Figma frame. */
export function ScreenPreview({ projectKey, screenId, name, image, isOldVersion, figmaUrl, hotspots, components, editable, activeComponent, onSelectComponent, onUploaded }: {
  projectKey: string; screenId: string; name: string; image: Img | null; isOldVersion: boolean; figmaUrl: string; hotspots: HotspotView[]; components: { id: string; name: string }[];
  editable: boolean; activeComponent: string | null; onSelectComponent: (id: string | null) => void; onUploaded: () => void;
}) {
  const router = useRouter();
  const embed = figmaEmbedUrl(figmaUrl);
  const [mode, setMode] = React.useState<"image" | "figma">(image || !embed ? "image" : "figma");
  const [drawing, setDrawing] = React.useState(false);
  const [draft, setDraft] = React.useState<(Box & { ox: number; oy: number }) | null>(null);
  const [activeSpot, setActiveSpot] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [dragOver, setDragOver] = React.useState(false);
  const [pending, start] = React.useTransition();
  const file = React.useRef<HTMLInputElement>(null);
  const canAnnotate = editable && !!image && !isOldVersion && mode === "image";
  const spot = hotspots.find((h) => h.id === activeSpot) ?? null;
  const nameOf = (id: string | null) => components.find((c) => c.id === id)?.name;

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", f);
      const res = await fetch(`/api/p/${projectKey}/screens/${screenId}/preview`, { method: "POST", body });
      const r = (await res.json().catch(() => ({}))) as { version?: number; error?: string };
      if (!res.ok) return void toast.error(r.error ?? (res.status === 413 ? "That image is too large to upload." : "Upload failed."));
      toast.success(`Preview saved as v${r.version}`);
      setMode("image");
      onUploaded();
      router.refresh();
    } catch {
      toast.error("Upload failed. Check your connection and try again.");
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  };

  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: clamp(((e.clientX - r.left) / r.width) * 100), y: clamp(((e.clientY - r.top) / r.height) * 100) };
  };
  const finish = () => {
    if (!draft) return;
    const { x, y, w, h } = draft;
    setDraft(null);
    if (w < 1 || h < 1) return; // a click, not a drag
    start(async () => {
      const r = await createHotspot(projectKey, screenId, { x, y, w, h }, { screenComponentId: activeComponent });
      if (!r.ok) return void toast.error(r.error);
      setDrawing(false);
      setActiveSpot(r.data!.id);
      router.refresh();
    });
  };
  const act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => start(async () => { const r = await fn(); if (r.ok) router.refresh(); else toast.error(r.error); });

  return (
    <section aria-label="Preview" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {embed && <Segmented aria-label="Preview source" value={mode} onChange={setMode} options={[{ value: "image", label: "Image", icon: <ImageIcon /> }, { value: "figma", label: "Figma", icon: <Frame /> }]} />}
        {image && mode === "image" && <span className="text-[12px] text-fg-muted">v{image.version}{image.width ? ` · ${image.width} × ${image.height}` : ""}{isOldVersion && " · older version, hotspots hidden"}</span>}
        <div className="ml-auto flex gap-2">
          {canAnnotate && <Button size="sm" variant={drawing ? "primary" : "secondary"} aria-pressed={drawing} onClick={() => setDrawing((d) => !d)}><SquareDashedMousePointer /> {drawing ? "Drag over an area…" : "Annotate"}</Button>}
          {editable && <>
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" tabIndex={-1} aria-label="Choose a preview image" onChange={(e) => void upload(e.target.files?.[0])} />
            <Button size="sm" variant="secondary" disabled={uploading} onClick={() => file.current?.click()}><Upload /> {uploading ? "Uploading…" : image ? "Upload new version" : "Upload preview"}</Button>
          </>}
        </div>
      </div>

      <div
        className={cn("overflow-hidden rounded-xl border border-border bg-bg-subtle shadow-sm", dragOver && "ring-2 ring-brand")}
        onDragOver={(e) => { if (editable && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragOver(true); } }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { if (!editable) return; e.preventDefault(); setDragOver(false); void upload(e.dataTransfer.files[0]); }}
      >
        {mode === "figma" && embed ? (
          <iframe src={embed} title={`${name} in Figma`} allowFullScreen loading="lazy" className="block aspect-[16/11] w-full" />
        ) : image ? (
          <div
            className={cn("relative select-none", drawing && "cursor-crosshair touch-none")}
            onPointerDown={(e) => { if (!drawing || pending) return; e.currentTarget.setPointerCapture(e.pointerId); const p = point(e); setDraft({ ox: p.x, oy: p.y, x: p.x, y: p.y, w: 0, h: 0 }); }}
            onPointerMove={(e) => { if (!draft) return; const p = point(e); setDraft({ ox: draft.ox, oy: draft.oy, x: Math.min(p.x, draft.ox), y: Math.min(p.y, draft.oy), w: Math.abs(p.x - draft.ox), h: Math.abs(p.y - draft.oy) }); }}
            onPointerUp={finish}
            onPointerCancel={() => setDraft(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/p/${projectKey}/screen-images/${image.id}`} alt={`${name}, version ${image.version}`} width={image.width ?? undefined} height={image.height ?? undefined} draggable={false} className="block h-auto w-full" />
            {!isOldVersion && hotspots.map((h, i) => {
              const on = h.id === activeSpot || (!!activeComponent && h.screenComponentId === activeComponent);
              return (
                <button
                  key={h.id} type="button" style={boxStyle(h)} aria-pressed={on} title={nameOf(h.screenComponentId) ?? h.note ?? undefined}
                  aria-label={`Annotation ${i + 1}: ${nameOf(h.screenComponentId) ?? h.note ?? "not linked yet"}`}
                  onClick={() => { const next = activeSpot === h.id ? null : h.id; setActiveSpot(next); onSelectComponent(next ? h.screenComponentId : null); }}
                  className={cn("absolute rounded-md border-2 transition-colors", drawing && "pointer-events-none", on ? "z-10 border-brand bg-brand/15" : "border-brand/45 hover:border-brand hover:bg-brand/10")}
                >
                  <span className="absolute -left-2.5 -top-2.5 flex size-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-brand-fg shadow">{i + 1}</span>
                </button>
              );
            })}
            {draft && <span aria-hidden style={boxStyle(draft)} className="pointer-events-none absolute rounded-md border-2 border-dashed border-brand bg-brand/15" />}
          </div>
        ) : (
          <div className="flex aspect-[16/9] flex-col items-center justify-center gap-1 px-6 text-center">
            <ImageIcon className="mb-2 size-7 text-fg-subtle" />
            <p className="text-sm font-medium">No preview yet</p>
            <p className="max-w-sm text-[13px] text-fg-muted">{editable ? "Drop a PNG, JPG or WebP here, or add a Figma link under Details." : "The designer hasn’t added an image or a Figma link."}</p>
          </div>
        )}
      </div>

      {spot && !isOldVersion && mode === "image" && (
        editable ? (
          <SpotEditor key={spot.id} n={hotspots.indexOf(spot) + 1} spot={spot} components={components} pending={pending}
            onSave={(m) => { if (m.screenComponentId !== undefined) onSelectComponent(m.screenComponentId); act(() => updateHotspot(projectKey, spot.id, m)); }}
            onDelete={() => { setActiveSpot(null); onSelectComponent(null); act(() => deleteHotspot(projectKey, spot.id)); }} />
        ) : spot.note && <p className="rounded-lg border border-border bg-surface p-3 text-[13px]"><span className="font-medium">Annotation {hotspots.indexOf(spot) + 1}:</span> {spot.note}</p>
      )}
    </section>
  );
}

function SpotEditor({ n, spot, components, pending, onSave, onDelete }: { n: number; spot: HotspotView; components: { id: string; name: string }[]; pending: boolean; onSave: (m: { screenComponentId?: string | null; note?: string }) => void; onDelete: () => void }) {
  const [note, setNote] = React.useState(spot.note ?? "");
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-2.5">
      <span className="flex size-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-brand-fg">{n}</span>
      <Select aria-label="Linked component" size="sm" className="w-48" value={spot.screenComponentId ?? "none"} onValueChange={(v) => onSave({ screenComponentId: v === "none" ? null : v })} options={[{ value: "none", label: "No component" }, ...components.map((c) => ({ value: c.id, label: c.name }))]} />
      <Input aria-label="Annotation note" className="h-8 min-w-40 flex-1 text-[13px]" placeholder="Note for developers…" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note.trim() !== (spot.note ?? "") && onSave({ note })} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      <Button size="icon" variant="ghost" aria-label={`Delete annotation ${n}`} disabled={pending} onClick={onDelete}><Trash2 /></Button>
    </div>
  );
}
