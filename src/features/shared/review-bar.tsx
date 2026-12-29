"use client";
import * as React from "react";
import { Check, Send, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/patterns/status-chip";
import { RequestChanges } from "./request-changes";

type Action = "submit" | "withdraw" | "approve" | "changes";

/** Draft → in review → approved / changes requested, with the buttons this person can use. */
export function ReviewBar({ status, hint, canEdit, canApprove, disabled, approveLabel, onAct, extra }: {
  status: string; hint: string; canEdit: boolean; canApprove: boolean; disabled: boolean; approveLabel: string; onAct: (a: Action, note?: string) => void; extra?: React.ReactNode;
}) {
  const open = status === "DRAFT" || status === "CHANGES_REQUESTED";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-bg-subtle p-3">
      <StatusChip status={status} />
      <span className="mr-auto min-w-40 flex-1 text-[13px] text-fg-muted">{hint}</span>
      {canEdit && open && <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onAct("submit")}><Send /> Submit for review</Button>}
      {canEdit && status === "IN_REVIEW" && <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onAct("withdraw")}><Undo2 /> Withdraw</Button>}
      {canApprove && status === "IN_REVIEW" && <><RequestChanges disabled={disabled} onSend={(note) => onAct("changes", note)} /><Button type="button" size="sm" disabled={disabled} onClick={() => onAct("approve")}><Check /> {approveLabel}</Button></>}
      {extra}
    </div>
  );
}
