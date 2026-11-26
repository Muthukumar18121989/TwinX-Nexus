import { cn } from "@/lib/utils";

export function ProgressBar({ value, className, label }: { value: number; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-soft" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? "Progress"}>
        <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${v}%` }} />
      </div>
      <span className="w-9 text-right text-[12px] tabular-nums text-fg-muted">{v}%</span>
    </div>
  );
}
