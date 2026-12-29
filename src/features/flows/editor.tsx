"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { addEdge, Background, Controls, MarkerType, MiniMap, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState, useReactFlow, type Connection, type Edge } from "@xyflow/react";
import "@xyflow/react/style.css";
import { ArrowLeft, Check, CircleAlert, CloudUpload, Flag, GitFork, Monitor, MousePointerClick, Play, RotateCcw, Send, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { StatusChip } from "@/components/patterns/status-chip";
import { CommentsThread } from "@/features/shared/comments-thread";
import { LinkPicker } from "@/features/shared/link-picker";
import { RequestChanges } from "@/features/shared/request-changes";
import { DrawerSection } from "@/features/shared/section";
import { deleteFlow, saveFlowGraph, setFlowStatus, setFlowStories, updateFlow, type FlowGraph } from "./actions";
import { FlowContext, KIND_LABEL, nodeTypes, type FlowScreen, type StepKind, type StepNode } from "./nodes";

type U = { id: string; name: string | null; email: string; image: string | null };
type Props = {
  projectKey: string; flow: { id: string; code: string; name: string; persona: string; description: string; status: string; graphVersion: number }; graph: FlowGraph; screens: FlowScreen[];
  stories: { id: string; code: string; asA: string; iWant: string }[]; storyOptions: { id: string; label: string }[] | null; comments: { id: string; authorId: string; body: string; createdAt: Date }[]; users: U[];
  changesNote: string | null; canEdit: boolean; canApprove: boolean; me: U;
};
type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
const SAVE_TEXT: Record<SaveState, string> = { saved: "Saved", dirty: "Unsaved changes", saving: "Saving…", error: "Not saved", conflict: "Changed by someone else" };
const PALETTE: [StepKind, React.ReactNode][] = [["SCREEN", <Monitor key="s" />], ["ACTION", <MousePointerClick key="a" />], ["DECISION", <GitFork key="d" />], ["START", <Play key="b" />], ["END", <Flag key="e" />]];
const edgeStyle = { type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 } } as const;

const toNodes = (g: FlowGraph): StepNode[] => g.nodes.map((n) => ({ id: n.id, type: n.kind, position: { x: n.x, y: n.y }, data: { label: n.label, screenId: n.screenId } }));
const toEdges = (g: FlowGraph): Edge[] => g.edges.map((e) => ({ id: e.id, source: e.sourceId, target: e.targetId, label: e.label ?? undefined, ...edgeStyle }));
const toGraph = (nodes: StepNode[], edges: Edge[]): FlowGraph => ({
  nodes: nodes.map((n) => ({ id: n.id, kind: n.type, label: n.data.label, x: Math.round(n.position.x), y: Math.round(n.position.y), screenId: n.data.screenId })),
  edges: edges.map((e) => ({ id: e.id, sourceId: e.source, targetId: e.target, label: typeof e.label === "string" ? e.label : null })),
});

export function FlowEditor(props: Props) {
  return <ReactFlowProvider><Editor {...props} /></ReactFlowProvider>;
}

function Editor({ projectKey, flow, graph, screens, stories, storyOptions, comments, users, changesNote, canEdit, canApprove, me }: Props) {
  const router = useRouter();
  const rf = useReactFlow();
  const canvas = React.useRef<HTMLDivElement>(null);
  const [pending, start] = React.useTransition();
  const editable = canEdit && (flow.status === "DRAFT" || flow.status === "CHANGES_REQUESTED");
  const [nodes, setNodes, onNodesChange] = useNodesState<StepNode>(toNodes(graph));
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(toEdges(graph));
  const [state, setState] = React.useState<SaveState>("saved");

  // ── Autosave: one request at a time, always sending the newest canvas ──
  const current = toGraph(nodes, edges);
  const key = JSON.stringify(current);
  const latest = React.useRef({ key, graph: current });
  latest.current = { key, graph: current };
  const savedKey = React.useRef(key);
  const version = React.useRef(flow.graphVersion);
  const inFlight = React.useRef<Promise<boolean> | null>(null);
  const blocked = React.useRef(false);

  const flush = React.useCallback(async (): Promise<boolean> => {
    while (inFlight.current) await inFlight.current;
    if (latest.current.key === savedKey.current) return true;
    if (blocked.current) return false;
    const sending = latest.current;
    setState("saving");
    inFlight.current = (async () => {
      try {
        const r = await saveFlowGraph(projectKey, flow.id, version.current, sending.graph);
        if (!r.ok) {
          if ("conflict" in r) blocked.current = true;
          setState("conflict" in r ? "conflict" : "error");
          toast.error(r.error);
          return false;
        }
        version.current = r.data!.version;
        savedKey.current = sending.key;
        setState(latest.current.key === sending.key ? "saved" : "dirty");
        return true;
      } catch {
        setState("error");
        return false;
      }
    })();
    const ok = await inFlight.current;
    inFlight.current = null;
    return ok;
  }, [flow.id, projectKey]);

  React.useEffect(() => {
    if (!editable || blocked.current || key === savedKey.current) return;
    setState("dirty");
    const t = setTimeout(() => void flush(), 900);
    return () => clearTimeout(t);
  }, [key, editable, flush]);
  // Leaving within the app still saves; closing the tab with unsaved work asks first.
  React.useEffect(() => {
    if (!editable) return;
    const warn = (e: BeforeUnloadEvent) => { if (latest.current.key !== savedKey.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); void flush(); };
  }, [editable, flush]);

  const byId = React.useMemo(() => new Map(screens.map((s) => [s.id, s])), [screens]);
  const context = React.useMemo(() => ({ projectKey, screens: byId }), [projectKey, byId]);
  const node = nodes.filter((n) => n.selected).length === 1 ? nodes.find((n) => n.selected) : undefined;
  const edge = !node && edges.filter((e) => e.selected).length === 1 ? edges.find((e) => e.selected) : undefined;

  const add = (kind: StepKind) => {
    // Place it right of the selected step and connect the two; otherwise drop it mid-view.
    const from = node ?? (nodes.length === 1 ? nodes[0] : undefined); // a new flow only has its Start step
    const box = canvas.current!.getBoundingClientRect();
    const position = from ? { x: from.position.x + 290, y: from.position.y } : rf.screenToFlowPosition({ x: box.left + box.width / 2 - 80, y: box.top + box.height / 2 - 40 });
    while (nodes.some((n) => Math.abs(n.position.x - position.x) < 150 && Math.abs(n.position.y - position.y) < 90)) position.y += 200;
    const id = crypto.randomUUID();
    const label = kind === "START" || kind === "END" ? KIND_LABEL[kind] : "";
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { id, type: kind, position, data: { label, screenId: null }, selected: true }]);
    if (from && from.type !== "END" && kind !== "START") setEdges((es) => [...es.map((e) => ({ ...e, selected: false })), { id: crypto.randomUUID(), source: from.id, target: id, ...edgeStyle }]);
    // Keep the new step in view once it has been measured.
    const right = rf.flowToScreenPosition({ x: position.x + 240, y: position.y + 200 });
    if (right.x > box.right || right.y > box.bottom) setTimeout(() => void rf.fitView({ padding: 40, maxZoom: 1, duration: 200 }), 60);
  };
  const connect = (c: Connection) => setEdges((es) => addEdge({ ...c, id: crypto.randomUUID(), ...edgeStyle }, es));
  const setData = (id: string, d: Partial<StepNode["data"]>) => setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...d } } : n)));
  const removeSelected = () => {
    const gone = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
    setEdges((es) => es.filter((e) => !e.selected && !gone.has(e.source) && !gone.has(e.target)));
    setNodes((ns) => ns.filter((n) => !gone.has(n.id)));
  };
  const status = (to: Parameters<typeof setFlowStatus>[2], done: string, note?: string) => start(async () => {
    if (to === "IN_REVIEW" && !(await flush())) return void toast.error("The latest changes aren’t saved yet, so it wasn’t submitted.");
    const r = await setFlowStatus(projectKey, flow.id, to, note);
    if (r.ok) { toast.success(done); router.refresh(); } else toast.error(r.error);
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <Link href={`/p/${projectKey}/ux/flows`} className="mb-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-fg-muted hover:text-fg"><ArrowLeft className="size-3.5" /> User flows</Link>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight">{flow.name}</h1><StatusChip status={flow.status} /></div>
          <p className="mt-1 text-[13px] text-fg-muted"><span className="font-mono text-[12px]">{flow.code}</span>{flow.persona && ` · ${flow.persona}`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable && <span role="status" data-testid="flow-save" className="mr-1 inline-flex items-center gap-1 text-[12px] text-fg-muted">{state === "saved" ? <Check className="size-3.5 text-success" /> : state === "error" || state === "conflict" ? <CircleAlert className="size-3.5 text-danger" /> : <CloudUpload className="size-3.5" />}{SAVE_TEXT[state]}</span>}
          {state === "error" && <Button size="sm" variant="secondary" onClick={() => void flush()}>Try again</Button>}
          {state === "conflict" && <Button size="sm" variant="secondary" onClick={() => { savedKey.current = latest.current.key; window.location.reload(); }}>Reload</Button>}
          {editable && <Button size="sm" disabled={pending} onClick={() => status("IN_REVIEW", "Submitted for review")}><Send /> Submit for review</Button>}
          {canEdit && flow.status === "IN_REVIEW" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => status("DRAFT", "Back to draft")}><Undo2 /> Withdraw</Button>}
          {canApprove && flow.status === "IN_REVIEW" && <><RequestChanges disabled={pending} onSend={(n) => status("CHANGES_REQUESTED", "Sent back to the designer", n)} /><Button size="sm" disabled={pending} onClick={() => status("APPROVED", "Flow approved")}><Check /> Approve flow</Button></>}
          {canEdit && flow.status === "APPROVED" && <Button size="sm" variant="secondary" disabled={pending} onClick={() => status("DRAFT", "Reopened as a draft")}><RotateCcw /> Reopen</Button>}
        </div>
      </div>
      {changesNote && <div className="rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-[13px]"><span className="font-medium">Changes requested:</span> {changesNote}</div>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div ref={canvas} className="relative h-[max(480px,calc(100vh-240px))] overflow-hidden rounded-xl border border-border bg-bg-subtle shadow-sm">
          {editable && (
            <div role="toolbar" aria-label="Add a step" className="absolute left-3 top-3 z-10 flex gap-0.5 rounded-lg border border-border bg-surface-raised p-1 shadow-md">
              {PALETTE.map(([k, icon]) => <Button key={k} size="sm" variant="ghost" className="h-7 px-2 text-[12px]" aria-label={`Add ${KIND_LABEL[k]}`} onClick={() => add(k)}>{icon}<span className="hidden sm:inline">{KIND_LABEL[k]}</span></Button>)}
            </div>
          )}
          <FlowContext.Provider value={context}>
            <ReactFlow<StepNode, Edge>
              nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={connect} nodeTypes={nodeTypes}
              fitView fitViewOptions={{ padding: 40, maxZoom: 1 }} minZoom={0.2} snapToGrid snapGrid={[10, 10]}
              nodesDraggable={editable} nodesConnectable={editable} deleteKeyCode={editable ? ["Backspace", "Delete"] : null} aria-label={`Canvas for ${flow.name}`}
            >
              <Background gap={20} />
              <Controls showInteractive={false} />
              {nodes.length > 8 && <MiniMap pannable zoomable className="!hidden md:!block" />}
            </ReactFlow>
          </FlowContext.Provider>
        </div>

        <aside className="space-y-6" aria-label="Flow panel">
          {node ? (
            <DrawerSection title={KIND_LABEL[node.type]} actions={editable && <Button size="icon" variant="ghost" className="size-7" aria-label="Delete step" onClick={removeSelected}><Trash2 /></Button>}>
              <div className="space-y-3">
                {node.type === "SCREEN" && <div className="space-y-1.5"><Label>Screen</Label><Select aria-label="Screen" size="sm" disabled={!editable} value={node.data.screenId ?? "none"} onValueChange={(v) => setData(node.id, { screenId: v === "none" ? null : v })} options={[{ value: "none", label: "Not linked" }, ...screens.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))]} /></div>}
                <div className="space-y-1.5"><Label htmlFor="fl-step">{node.type === "DECISION" ? "Question" : "Label"}</Label><Input id="fl-step" maxLength={200} disabled={!editable} className="h-8 text-[13px]" value={node.data.label} placeholder={node.type === "SCREEN" ? byId.get(node.data.screenId ?? "")?.name : undefined} onChange={(e) => setData(node.id, { label: e.target.value })} /></div>
                {node.data.screenId && byId.has(node.data.screenId) && <Button asChild size="sm" variant="secondary" className="w-full"><Link href={`/p/${projectKey}/ux/screens/${byId.get(node.data.screenId)!.code}`}>Open screen</Link></Button>}
              </div>
            </DrawerSection>
          ) : edge ? (
            <DrawerSection title="Connection" actions={editable && <Button size="icon" variant="ghost" className="size-7" aria-label="Delete connection" onClick={removeSelected}><Trash2 /></Button>}>
              <div className="space-y-1.5"><Label htmlFor="fl-edge">Label</Label><Input id="fl-edge" maxLength={120} disabled={!editable} className="h-8 text-[13px]" placeholder="Yes, No, Cancel…" value={typeof edge.label === "string" ? edge.label : ""} onChange={(e) => setEdges((es) => es.map((x) => (x.id === edge.id ? { ...x, label: e.target.value } : x)))} /></div>
            </DrawerSection>
          ) : <About projectKey={projectKey} flow={flow} editable={editable} />}
          {storyOptions && (
            <DrawerSection title="User stories" count={stories.length} actions={canEdit && <LinkPicker label="User stories" options={storyOptions} selected={stories.map((s) => s.id)} onSave={async (ids) => { const r = await setFlowStories(projectKey, flow.id, ids); if (r.ok) { toast.success("Links updated"); router.refresh(); } else toast.error(r.error); }} />}>
              {stories.length ? <ul className="space-y-2 text-[13px]">{stories.map((s) => <li key={s.id}><Link href={`/p/${projectKey}/requirements/backlog?open=USER_STORY:${s.id}`} className="hover:text-brand hover:underline"><span className="font-mono text-[11px] text-fg-subtle">{s.code}</span> As a {s.asA}, I want {s.iWant}</Link></li>)}</ul> : <p className="text-[13px] text-fg-subtle">None linked.</p>}
            </DrawerSection>
          )}
          <DrawerSection title="Comments" count={comments.length}><CommentsThread projectKey={projectKey} entityType="USER_FLOW" entityId={flow.id} comments={comments} users={users} me={me} /></DrawerSection>
        </aside>
      </div>
    </div>
  );
}

function About({ projectKey, flow, editable }: { projectKey: string; flow: Props["flow"]; editable: boolean }) {
  const router = useRouter();
  const [f, setF] = React.useState({ name: flow.name, persona: flow.persona, description: flow.description });
  const [pending, start] = React.useTransition();
  const dirty = f.name !== flow.name || f.persona !== flow.persona || f.description !== flow.description;
  if (!editable) return <DrawerSection title="About"><p className="whitespace-pre-wrap text-[13px] text-fg-muted">{flow.description || "No description."}</p></DrawerSection>;
  return (
    <DrawerSection title="About">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await updateFlow(projectKey, flow.id, f); if (r.ok) { toast.success("Saved"); router.refresh(); } else toast.error(r.error); }); }}>
        <div className="space-y-1.5"><Label htmlFor="fa-name">Name</Label><Input id="fa-name" className="h-8 text-[13px]" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor="fa-persona">Persona</Label><Input id="fa-persona" className="h-8 text-[13px]" value={f.persona} onChange={(e) => setF({ ...f, persona: e.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor="fa-desc">Goal</Label><Textarea id="fa-desc" rows={3} className="text-[13px]" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        <div className="flex justify-between">
          <Button type="button" size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => { if (window.confirm(`Delete ${flow.name}? This can't be undone.`)) start(async () => { const r = await deleteFlow(projectKey, flow.id); if (r.ok) { toast.success("Flow deleted"); router.push(`/p/${projectKey}/ux/flows`); } else toast.error(r.error); }); }}><Trash2 /> Delete</Button>
          <Button size="sm" type="submit" disabled={!dirty || pending}>{pending ? "Saving…" : "Save"}</Button>
        </div>
      </form>
      <p className="mt-3 text-[12px] text-fg-subtle">Select a step to edit it. Adding a step while one is selected connects them. Drag from the dot on a step’s edge to connect any two.</p>
    </DrawerSection>
  );
}
