"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Check, Code2, Eye, Lock, PenTool, RotateCcw, Send, Undo2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Pill, StatusChip } from "@/components/patterns/status-chip";
import { CommentsThread } from "@/features/shared/comments-thread";
import { LinkPicker } from "@/features/shared/link-picker";
import { RequestChanges } from "@/features/shared/request-changes";
import { DrawerSection } from "@/features/shared/section";
import type { Person } from "@/server/members";
import { cn, formatDate, timeAgo } from "@/lib/utils";
import { changeScreenState, setScreenRequirements, updateScreen } from "./actions";
import { ComponentList, type ScreenComponentView } from "./component-list";
import { BREAKPOINTS, isEditableStatus } from "./labels";
import { ScreenPreview, type HotspotView } from "./preview";
import { Thumb } from "./library";
import type { ScreenSnapshot, ScreenTransition } from "./service";

type U = { id: string; name: string | null; email: string; image: string | null };
type Version = { id: string; version: number; note: string | null; fileName: string | null; hasImage: boolean; width: number | null; height: number | null; snapshot: ScreenSnapshot | null; createdById: string; createdAt: Date };
type Props = {
  projectKey: string;
  screen: { id: string; code: string; name: string; module: string; route: string; figmaUrl: string; designStatus: string; buildStatus: string; version: number; designerId: string | null; readyForDevAt: Date | null; a11yNotes: string; responsiveNotes: Record<string, string> };
  components: ScreenComponentView[]; hotspots: HotspotView[]; versions: Version[]; iaNodes: { id: string; label: string }[]; flows: { id: string; code: string; name: string }[];
  requirements: { id: string; code: string; title: string; status: string }[]; requirementOptions: { id: string; label: string }[] | null;
  people: Person[]; library: { id: string; name: string; category: string | null }[]; screens: { id: string; code: string; name: string }[];
  comments: { id: string; authorId: string; body: string; createdAt: Date }[]; activity: { id: string; actorId: string; summary: string | null; createdAt: Date }[]; users: U[];
  changesRequested: { comment: string | null; actorId: string; createdAt: Date } | null; canEdit: boolean; canApprove: boolean; buildHref: string | null; me: U;
};
const TABS = [["components", "Components"], ["notes", "Notes"], ["details", "Details"], ["comments", "Comments"], ["history", "History"]] as const;
type Tab = (typeof TABS)[number][0];

export function ScreenDetail(props: Props) {
  const { projectKey, screen: s, components, hotspots, versions, canEdit, canApprove, users } = props;
  const router = useRouter();
  const [tab, setTab] = React.useState<Tab>("components");
  const [active, setActive] = React.useState<string | null>(null);
  const [viewing, setViewing] = React.useState<string | null>(null); // an older version picked in History
  const [pending, start] = React.useTransition();
  const editable = canEdit && isEditableStatus(s.designStatus);
  const latest = versions.find((v) => v.hasImage) ?? null;
  const shown = versions.find((v) => v.id === viewing) ?? latest;
  const who = (id: string) => users.find((u) => u.id === id);

  const act = (action: ScreenTransition, done: string, note?: string) => start(async () => {
    const r = await changeScreenState(projectKey, s.id, action, note);
    if (r.ok) { toast.success(done); setViewing(null); router.refresh(); } else toast.error(r.error);
  });
  const select = (id: string | null) => { setActive(id); if (id) setTab("components"); };

  const numbers = new Map<string, number[]>();
  hotspots.forEach((h, i) => { if (h.screenComponentId) numbers.set(h.screenComponentId, [...(numbers.get(h.screenComponentId) ?? []), i + 1]); });
  const counts: Partial<Record<Tab, number>> = { components: components.length, comments: props.comments.length };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <Link href={`/p/${projectKey}/ux/screens`} className="mb-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-fg-muted hover:text-fg"><ArrowLeft className="size-3.5" /> Screens</Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{s.name}</h1>
            <StatusChip status={s.designStatus} /><Pill>v{s.version}</Pill>
          </div>
          <p className="mt-1 flex flex-wrap gap-x-2 text-[13px] text-fg-muted"><span className="font-mono text-[12px]">{s.code}</span>{s.module && <span>· {s.module}</span>}{s.route && <span className="font-mono text-[12px]">· {s.route}</span>}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && s.designStatus === "WIREFRAME" && <Button size="sm" variant="secondary" disabled={pending} onClick={() => act("start", "Moved to In design")}><PenTool /> Start design</Button>}
          {editable && <Button size="sm" disabled={pending} onClick={() => act("submit", "Submitted for design review")}><Send /> Submit for review</Button>}
          {canEdit && s.designStatus === "IN_REVIEW" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => act("withdraw", "Back in design")}><Undo2 /> Withdraw</Button>}
          {canApprove && s.designStatus === "IN_REVIEW" && <>
            <RequestChanges disabled={pending} onSend={(note) => act("changes", "Sent back to the designer", note)} />
            <Button size="sm" disabled={pending} onClick={() => act("approve", "Design approved")}><Check /> Approve design</Button>
          </>}
          {canEdit && (s.designStatus === "APPROVED" || s.designStatus === "HANDED_OFF") && <Button size="sm" variant="secondary" disabled={pending} onClick={() => act("reopen", `Started v${s.version + 1}`)}><RotateCcw /> New version</Button>}
          {canEdit && s.designStatus === "APPROVED" && <Button size="sm" disabled={pending} onClick={() => act("handoff", "Handed off. Developers have been notified.")}><Code2 /> Ready for dev</Button>}
        </div>
      </div>

      {props.changesRequested && (
        <div className="rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-[13px]"><span className="font-medium">{who(props.changesRequested.actorId)?.name ?? "The reviewer"} asked for changes</span> <span className="text-fg-muted">{timeAgo(props.changesRequested.createdAt)}</span><p className="mt-0.5">{props.changesRequested.comment}</p></div>
      )}
      {s.designStatus === "HANDED_OFF" && (
        <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft px-4 py-2.5 text-[13px]"><Code2 className="size-4 text-success" /><span><span className="font-medium">Ready for development</span>{s.readyForDevAt && ` since ${formatDate(s.readyForDevAt, { day: "numeric", month: "short", year: "numeric" })}`}. The design below is final.</span><span className="ml-auto">{props.buildHref ? <Link href={props.buildHref} aria-label="Open in the build tracker" title="Open in the build tracker"><StatusChip status={s.buildStatus} /></Link> : <StatusChip status={s.buildStatus} />}</span></div>
      )}
      {canEdit && !editable && s.designStatus !== "HANDED_OFF" && <p className="flex items-center gap-1.5 text-[12px] text-fg-muted"><Lock className="size-3.5" /> {s.designStatus === "IN_REVIEW" ? "Locked while in review. Withdraw it to make changes." : "Approved and locked. Hand it off, or start a new version to change it."}</p>}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="lg:sticky lg:top-5">
          <ScreenPreview
            key={shown?.id ?? "none"}
            projectKey={projectKey} screenId={s.id} name={s.name} image={shown} isOldVersion={!!shown && shown.id !== latest?.id} figmaUrl={s.figmaUrl} hotspots={hotspots}
            components={components.map((c) => ({ id: c.id, name: c.instanceName || c.base }))} editable={editable} activeComponent={active} onSelectComponent={select} onUploaded={() => setViewing(null)}
          />
        </div>
        <div className="min-w-0">
          <div role="tablist" aria-label="Screen information" className="mb-4 flex gap-0.5 overflow-x-auto border-b border-border">
            {TABS.map(([k, label], i) => (
              <button
                key={k} id={`tab-${k}`} role="tab" type="button" aria-selected={tab === k} aria-controls="screen-panel" tabIndex={tab === k ? 0 : -1} onClick={() => setTab(k)}
                onKeyDown={(e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { const next = TABS[(i + d + TABS.length) % TABS.length][0]; setTab(next); document.getElementById(`tab-${next}`)?.focus(); } }}
                className={cn("-mb-px whitespace-nowrap border-b-2 px-2.5 py-2 text-[13px] font-medium", tab === k ? "border-brand text-fg" : "border-transparent text-fg-muted hover:text-fg")}
              >{label}{counts[k] ? <span className="ml-1 text-[11px] text-fg-subtle">{counts[k]}</span> : null}</button>
            ))}
          </div>
          <div role="tabpanel" id="screen-panel" aria-labelledby={`tab-${tab}`}>
            {tab === "components" && <ComponentList projectKey={projectKey} screenId={s.id} items={components} library={props.library} screens={props.screens} numbers={numbers} editable={editable} active={active} onSelect={setActive} />}
            {tab === "notes" && <Notes key={s.version} projectKey={projectKey} screen={s} editable={editable} />}
            {tab === "details" && <Details {...props} editable={editable} />}
            {tab === "comments" && <CommentsThread projectKey={projectKey} entityType="SCREEN" entityId={s.id} comments={props.comments} users={users} me={props.me} />}
            {tab === "history" && <History versions={versions} activity={props.activity} who={who} projectKey={projectKey} name={s.name} shownId={shown?.id ?? null} onView={setViewing} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function Notes({ projectKey, screen, editable }: { projectKey: string; screen: Props["screen"]; editable: boolean }) {
  const router = useRouter();
  const [r, setR] = React.useState(screen.responsiveNotes);
  const [a11y, setA11y] = React.useState(screen.a11yNotes);
  const [pending, start] = React.useTransition();
  const dirty = a11y !== screen.a11yNotes || BREAKPOINTS.some(([k]) => (r[k] ?? "") !== (screen.responsiveNotes[k] ?? ""));
  if (!editable)
    return (
      <div className="space-y-6">
        <DrawerSection title="Responsive"><dl className="space-y-3 text-[13px]">{BREAKPOINTS.map(([k, label]) => <div key={k}><dt className="font-medium">{label}</dt><dd className="whitespace-pre-wrap text-fg-muted">{screen.responsiveNotes[k] || "No notes."}</dd></div>)}</dl></DrawerSection>
        <DrawerSection title="Accessibility"><p className="whitespace-pre-wrap text-[13px] text-fg-muted">{screen.a11yNotes || "No notes."}</p></DrawerSection>
      </div>
    );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const res = await updateScreen(projectKey, screen.id, { responsiveNotes: r, a11yNotes: a11y }); if (res.ok) { toast.success("Notes saved"); router.refresh(); } else toast.error(res.error); }); }}>
      {BREAKPOINTS.map(([k, label]) => <div key={k} className="space-y-1.5"><Label htmlFor={`rn-${k}`}>{label}</Label><Textarea id={`rn-${k}`} rows={2} className="min-h-16 text-[13px]" value={r[k] ?? ""} onChange={(e) => setR({ ...r, [k]: e.target.value })} placeholder={k === "desktop" ? "Layout at 1280px and up…" : k === "tablet" ? "What changes at 768px…" : "What stacks, hides or moves on phones…"} /></div>)}
      <div className="space-y-1.5"><Label htmlFor="rn-a11y">Accessibility</Label><Textarea id="rn-a11y" rows={4} className="text-[13px]" value={a11y} onChange={(e) => setA11y(e.target.value)} placeholder="Focus order, labels, announcements, contrast…" /></div>
      <div className="flex justify-end"><Button size="sm" type="submit" disabled={!dirty || pending}>{pending ? "Saving…" : "Save notes"}</Button></div>
    </form>
  );
}

function Details({ projectKey, screen: s, people, requirements, requirementOptions, flows, iaNodes, canEdit, editable }: Props & { editable: boolean }) {
  const router = useRouter();
  const saved = { name: s.name, module: s.module, route: s.route, figmaUrl: s.figmaUrl, designerId: s.designerId };
  const [f, setF] = React.useState(saved);
  const [pending, start] = React.useTransition();
  const changed = Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== saved[k as keyof typeof saved]));
  const text = (k: "name" | "module" | "route" | "figmaUrl", label: string, on: boolean, extra?: string) => (
    <div className="space-y-1.5"><Label htmlFor={`sd-${k}`}>{label}</Label><Input id={`sd-${k}`} disabled={!on} className={cn("h-8 text-[13px]", extra)} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={k === "figmaUrl" ? "https://www.figma.com/design/…" : undefined} /></div>
  );
  return (
    <div className="space-y-6">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await updateScreen(projectKey, s.id, changed); if (r.ok) { toast.success("Saved"); router.refresh(); } else toast.error(r.error); }); }}>
        {text("name", "Name", canEdit)}
        <div className="grid grid-cols-2 gap-3">{text("module", "Module", canEdit)}{text("route", "Route", canEdit, "font-mono text-[12px]")}</div>
        {text("figmaUrl", "Figma link", editable)}
        <div className="space-y-1.5"><Label>Designer</Label><Select aria-label="Designer" size="sm" disabled={!canEdit} placeholder="Unassigned" value={f.designerId ?? ""} onValueChange={(designerId) => setF({ ...f, designerId })} options={people.map((p) => ({ value: p.id, label: p.name ?? p.email }))} /></div>
        {canEdit && <div className="flex justify-end"><Button size="sm" type="submit" disabled={pending || !Object.keys(changed).length}>{pending ? "Saving…" : "Save details"}</Button></div>}
      </form>
      {requirementOptions && (
        <DrawerSection title="Requirements" count={requirements.length} actions={canEdit && <LinkPicker label="Requirements" options={requirementOptions} selected={requirements.map((r) => r.id)} onSave={async (ids) => { const r = await setScreenRequirements(projectKey, s.id, ids); if (r.ok) { toast.success("Links updated"); router.refresh(); } else toast.error(r.error); }} />}>
          {requirements.length ? <ul className="space-y-1.5">{requirements.map((r) => <li key={r.id} className="flex items-center gap-2 text-[13px]"><Link href={`/p/${projectKey}/requirements?open=${r.id}`} className="min-w-0 flex-1 truncate hover:text-brand hover:underline"><span className="font-mono text-[11px] text-fg-subtle">{r.code}</span> {r.title}</Link><StatusChip status={r.status} /></li>)}</ul> : <p className="text-[13px] text-fg-subtle">None linked.</p>}
        </DrawerSection>
      )}
      <DrawerSection title="User flows" count={flows.length}>
        {flows.length ? <ul className="space-y-1.5 text-[13px]">{flows.map((x) => <li key={x.id}><Link href={`/p/${projectKey}/ux/flows/${x.id}`} className="hover:text-brand hover:underline"><span className="font-mono text-[11px] text-fg-subtle">{x.code}</span> {x.name}</Link></li>)}</ul> : <p className="text-[13px] text-fg-subtle">Not used in a flow yet.</p>}
      </DrawerSection>
      <DrawerSection title="In the sitemap"><p className="text-[13px]">{iaNodes.length ? <Link href={`/p/${projectKey}/ux/ia`} className="hover:text-brand hover:underline">{iaNodes.map((n) => n.label).join(", ")}</Link> : <span className="text-fg-subtle">Not placed yet.</span>}</p></DrawerSection>
    </div>
  );
}

function History({ versions, activity, who, projectKey, name, shownId, onView }: { versions: Version[]; activity: Props["activity"]; who: (id: string) => U | undefined; projectKey: string; name: string; shownId: string | null; onView: (id: string) => void }) {
  return (
    <div className="space-y-6">
      <DrawerSection title="Versions" count={versions.length}>
        {!versions.length && <p className="text-[13px] text-fg-subtle">Upload a preview to start the version history.</p>}
        <ul className="space-y-2">
          {versions.map((v) => (
            <li key={v.id} className={cn("rounded-lg border p-2.5", v.id === shownId ? "border-brand/60" : "border-border")}>
              <div className="flex items-center gap-3">
                <Thumb projectKey={projectKey} imageId={v.hasImage ? v.id : null} name={`${name} v${v.version}`} className="h-10 w-16" />
                <div className="min-w-0 flex-1 text-[13px]"><p className="font-medium">v{v.version}{v.snapshot && <span className="ml-1.5 font-normal text-success">Approved</span>}</p><p className="truncate text-[12px] text-fg-muted">{who(v.createdById)?.name ?? "Someone"} · {timeAgo(v.createdAt)}</p></div>
                {v.hasImage && v.id !== shownId && <Button size="sm" variant="ghost" aria-label={`View v${v.version}`} onClick={() => onView(v.id)}><Eye /> View</Button>}
              </div>
              {v.note && <p className="mt-2 text-[12px] text-fg-muted">{v.note}</p>}
              {v.snapshot && <details className="mt-2 text-[12px]"><summary className="cursor-pointer text-fg-muted">Approved spec: {v.snapshot.components.length} component{v.snapshot.components.length === 1 ? "" : "s"}</summary><ul className="mt-1.5 space-y-1 pl-3">{v.snapshot.components.map((c, i) => <li key={i}><span className="font-medium">{c.name}</span>{c.variant && ` (${c.variant})`}{c.functionality && <span className="text-fg-muted">: {c.functionality}</span>}</li>)}</ul></details>}
            </li>
          ))}
        </ul>
      </DrawerSection>
      <DrawerSection title="Activity">
        {activity.length ? <ol className="space-y-2.5">{activity.map((a) => { const u = who(a.actorId); return <li key={a.id} className="flex gap-2 text-[13px]"><Avatar name={u?.name} email={u?.email} image={u?.image} size={20} /><p className="min-w-0"><span className="font-medium">{u?.name ?? "Someone"}</span> {a.summary} <span className="text-fg-subtle">{timeAgo(a.createdAt)}</span></p></li>; })}</ol> : <p className="text-[13px] text-fg-subtle">Nothing yet.</p>}
      </DrawerSection>
    </div>
  );
}
