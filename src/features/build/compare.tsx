"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check, Columns2, ExternalLink, ImageIcon, SplitSquareHorizontal, Undo2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Segmented } from "@/components/ui/tabs";
import { StatusChip } from "@/components/patterns/status-chip";
import { useAct } from "@/features/shared/hooks";
import { timeAgo } from "@/lib/utils";
import { setChecklistItem } from "./actions";

type Img = { id: string; width: number | null; height: number | null };
type Shot = Img & { fileName: string; createdAt: Date; by: string };

export function BuildCompare({ projectKey, screen, design, shots, seesUx, canEdit, canPassQa }: {
  projectKey: string; screen: { id: string; code: string; name: string; buildStatus: string; stagingUrl: string | null; qaPassed: boolean }; design: (Img & { version: number }) | null; shots: Shot[]; seesUx: boolean; canEdit: boolean; canPassQa: boolean;
}) {
  const router = useRouter();
  const { pending, act } = useAct();
  const [mode, setMode] = React.useState<"side" | "slide">("side");
  const [shotId, setShotId] = React.useState<string | null>(null);
  const [split, setSplit] = React.useState(50);
  const [uploading, setUploading] = React.useState(false);
  const file = React.useRef<HTMLInputElement>(null);
  const shot = shots.find((s) => s.id === shotId) ?? shots[0] ?? null;
  const designSrc = design && `/api/p/${projectKey}/screen-images/${design.id}`;
  const shotSrc = shot && `/api/p/${projectKey}/build-shots/${shot.id}`;

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", f);
      const res = await fetch(`/api/p/${projectKey}/screens/${screen.id}/build-shot`, { method: "POST", body });
      const r = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) return void toast.error(r.error ?? (res.status === 413 ? "That image is too large to upload." : "Upload failed."));
      toast.success("Screenshot added");
      setShotId(null);
      router.refresh();
    } catch { toast.error("Upload failed. Check your connection and try again."); } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  };
  /* eslint-disable @next/next/no-img-element -- private images that need the viewer's session */
  const pane = (title: string, meta: string, src: string | null, alt: string, empty: string) => (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex items-baseline gap-2 text-[13px]"><span className="font-medium">{title}</span><span className="truncate text-[12px] text-fg-muted">{meta}</span></figcaption>
      <div className="overflow-hidden rounded-xl border border-border bg-bg-subtle shadow-sm">
        {src ? <a href={src} target="_blank" rel="noreferrer" title="Open full size"><img src={src} alt={alt} className="block h-auto w-full" /></a> : <div className="flex aspect-[16/10] flex-col items-center justify-center gap-2 px-6 text-center text-[13px] text-fg-muted"><ImageIcon className="size-6 text-fg-subtle" />{empty}</div>}
      </div>
    </figure>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link href={`/p/${projectKey}/frontend?open=${screen.id}`} className="mb-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-fg-muted hover:text-fg"><ArrowLeft className="size-3.5" /> Frontend</Link>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight">{screen.name}</h1><StatusChip status={screen.buildStatus} />{screen.qaPassed && <StatusChip status="PASS" label="Design QA passed" />}</div>
          <p className="mt-1 text-[13px] text-fg-muted"><span className="font-mono text-[12px]">{screen.code}</span> · Design compared with the build</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {screen.stagingUrl && <Button asChild size="sm" variant="secondary"><a href={screen.stagingUrl} target="_blank" rel="noreferrer">Open staging <ExternalLink /></a></Button>}
          {canEdit && <><input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" tabIndex={-1} aria-label="Choose a build screenshot" onChange={(e) => void upload(e.target.files?.[0])} /><Button size="sm" variant="secondary" disabled={uploading} onClick={() => file.current?.click()}><Upload /> {uploading ? "Uploading…" : "Upload screenshot"}</Button></>}
          {canPassQa && (screen.qaPassed
            ? screen.buildStatus !== "DONE" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => setChecklistItem(projectKey, screen.id, "designQa", false), "Design QA reopened")}><Undo2 /> Reopen design QA</Button>
            : <Button size="sm" disabled={pending || !shot} title={shot ? undefined : "Upload a screenshot of the build first"} onClick={() => act(() => setChecklistItem(projectKey, screen.id, "designQa", true), "Design QA passed")}><Check /> Pass design QA</Button>)}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented aria-label="Comparison" value={mode} onChange={setMode} options={[{ value: "side", label: "Side by side", icon: <Columns2 /> }, { value: "slide", label: "Slider", icon: <SplitSquareHorizontal /> }]} />
        {shots.length > 1 && <Select aria-label="Build screenshot" size="sm" className="w-72" value={shot!.id} onValueChange={setShotId} options={shots.map((s, i) => ({ value: s.id, label: `${i ? "" : "Latest · "}${s.by}, ${timeAgo(s.createdAt)}` }))} />}
      </div>
      {mode === "slide" && designSrc && shotSrc ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-[13px]"><span className="font-medium">Build</span><input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="Share of the design shown" className="flex-1 accent-[var(--brand)]" /><span className="font-medium">Design</span></div>
          <div className="relative overflow-hidden rounded-xl border border-border bg-bg-subtle shadow-sm">
            <img src={shotSrc} alt={`Build of ${screen.name}`} className="block h-auto w-full" />
            <img src={designSrc} alt={`Design of ${screen.name}`} className="absolute inset-x-0 top-0 block h-auto w-full" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
            <span aria-hidden className="absolute inset-y-0 w-0.5 bg-brand" style={{ left: `${split}%` }} />
          </div>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {pane("Design", design ? `v${design.version}${design.width ? ` · ${design.width} × ${design.height}` : ""}` : "", designSrc, `Design of ${screen.name}`, seesUx ? "The designer hasn’t uploaded a preview." : "You don’t have access to the UX module.")}
          {pane("Build", shot ? `${shot.by}, ${timeAgo(shot.createdAt)}` : "", shotSrc, `Build of ${screen.name}`, canEdit ? "Upload a screenshot of the built screen." : "No screenshot of the build yet.")}
        </div>
      )}
    </div>
  );
  /* eslint-enable @next/next/no-img-element */
}
