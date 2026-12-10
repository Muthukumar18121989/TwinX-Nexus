"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { decideApproval } from "./actions";

export function ApprovalActions({ projectKey, kind, id, label }: { projectKey: string; kind: "requirement" | "design" | "release"; id: string; label: string }) {
  const [pending, start] = React.useTransition();
  const router = useRouter();
  const run = (decision: "approve" | "changes") =>
    start(async () => {
      const r = await decideApproval(projectKey, kind, id, decision);
      if (r.ok) {
        toast.success(decision === "approve" ? (kind === "release" ? `Signed off ${label}` : `Approved ${label}`) : `Sent ${label} back for changes`);
        router.refresh();
      } else toast.error(r.error);
    });
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {kind !== "release" && (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run("changes")} aria-label={`Request changes on ${label}`}>
          <Undo2 /> Changes
        </Button>
      )}
      <Button size="sm" variant="secondary" disabled={pending} onClick={() => run("approve")} aria-label={`${kind === "release" ? "Sign off" : "Approve"} ${label}`}>
        <Check /> {kind === "release" ? "Sign off" : "Approve"}
      </Button>
    </div>
  );
}
