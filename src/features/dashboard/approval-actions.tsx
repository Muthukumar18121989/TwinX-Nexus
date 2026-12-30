"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Undo2 } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { decideApproval } from "./actions";

export type ApprovalKind = "requirement" | "design" | "release" | "adr" | "contract";

export function ApprovalActions({ projectKey, kind, id, label }: { projectKey: string; kind: ApprovalKind; id: string; label: string }) {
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
  const verb = kind === "release" ? "Sign off" : "Approve";
  return (
    <div className="flex shrink-0 items-center gap-1">
      {kind !== "release" ? (
        <Tooltip content="Request changes">
          <button
            type="button"
            disabled={pending}
            onClick={() => run("changes")}
            aria-label={`Request changes on ${label}`}
            className="inline-flex size-8 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-50"
          >
            <Undo2 className="size-4" />
          </button>
        </Tooltip>
      ) : (
        <span className="size-8" aria-hidden />
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => run("approve")}
        aria-label={`${verb} ${label}`}
        className={cn(
          "inline-flex h-8 w-[92px] items-center justify-center gap-1.5 rounded-lg bg-brand-soft text-[12.5px] font-medium text-brand-soft-fg transition-colors",
          "hover:bg-brand hover:text-brand-fg disabled:opacity-50",
        )}
      >
        <Check className="size-3.5" /> {verb}
      </button>
    </div>
  );
}
