"use client";
import * as React from "react";
import { Handle, Position, type Node, type NodeProps, type NodeTypes } from "@xyflow/react";
import { Flag, GitFork, ImageOff, MousePointerClick, Play } from "lucide-react";
import { StatusChip } from "@/components/patterns/status-chip";
import { cn } from "@/lib/utils";

export type StepKind = "START" | "SCREEN" | "ACTION" | "DECISION" | "END";
export type FlowScreen = { id: string; code: string; name: string; designStatus: string; imageId: string | null };
export type StepNode = Node<{ label: string; screenId: string | null }, StepKind>;

export const KIND_LABEL: Record<StepKind, string> = { START: "Start", SCREEN: "Screen", ACTION: "Action", DECISION: "Decision", END: "End" };

/** Screens by id, so a node always shows the screen's current name, status and preview. */
export const FlowContext = React.createContext<{ projectKey: string; screens: Map<string, FlowScreen> }>({ projectKey: "", screens: new Map() });

const handle = "!size-2.5 !border-2 !border-surface !bg-fg-subtle hover:!bg-brand";
const ring = (on: boolean) => (on ? "border-brand ring-3 ring-ring/25" : "border-border-strong");
const Ends = ({ kind }: { kind: StepKind }) => (
  <>
    {kind !== "START" && <Handle type="target" position={Position.Left} className={handle} />}
    {kind !== "END" && <Handle type="source" position={Position.Right} className={handle} />}
  </>
);

function Terminal({ data, type, selected }: NodeProps<StepNode>) {
  const Icon = type === "START" ? Play : Flag;
  return <div className={cn("flex items-center gap-1.5 rounded-full border bg-fg px-4 py-2 text-[13px] font-medium text-bg shadow-sm", ring(!!selected))}><Icon className="size-3.5" />{data.label || KIND_LABEL[type]}<Ends kind={type} /></div>;
}

function Action({ data, selected }: NodeProps<StepNode>) {
  return <div className={cn("flex w-44 items-start gap-2 rounded-lg border bg-surface px-3 py-2.5 text-[13px] shadow-sm", ring(!!selected))}><MousePointerClick className="mt-0.5 size-4 shrink-0 text-info" /><span className="min-w-0 break-words">{data.label || "Action"}</span><Ends kind="ACTION" /></div>;
}

function Decision({ data, selected }: NodeProps<StepNode>) {
  return (
    <div className={cn("w-44 rounded-lg border border-l-4 bg-warning-soft px-3 py-2.5 text-[13px] shadow-sm", selected ? "border-brand ring-3 ring-ring/25" : "border-warning/60")}>
      <span className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-warning"><GitFork className="size-3.5" /> Decision</span>
      <span className="break-words font-medium">{data.label || "Yes or no?"}</span><Ends kind="DECISION" />
    </div>
  );
}

function ScreenStep({ data, selected }: NodeProps<StepNode>) {
  const { projectKey, screens } = React.useContext(FlowContext);
  const s = data.screenId ? screens.get(data.screenId) : undefined;
  return (
    <div className={cn("w-52 overflow-hidden rounded-lg border bg-surface shadow-md", ring(!!selected))}>
      <div className="flex h-28 items-center justify-center border-b border-border bg-bg-subtle">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s?.imageId ? <img src={`/api/p/${projectKey}/screen-images/${s.imageId}?thumb`} alt="" draggable={false} className="size-full object-cover object-top" /> : <ImageOff className="size-5 text-fg-subtle" />}
      </div>
      <div className="space-y-1.5 px-3 py-2">
        <p className="truncate text-[13px] font-medium">{data.label || s?.name || "Pick a screen"}</p>
        {s ? <div className="flex items-center justify-between gap-1"><span className="font-mono text-[11px] text-fg-subtle">{s.code}</span><StatusChip status={s.designStatus} /></div> : <p className="text-[11px] text-fg-subtle">Not linked to a screen</p>}
      </div>
      <Ends kind="SCREEN" />
    </div>
  );
}

export const nodeTypes = { START: Terminal, END: Terminal, ACTION: Action, DECISION: Decision, SCREEN: ScreenStep } as unknown as NodeTypes;
