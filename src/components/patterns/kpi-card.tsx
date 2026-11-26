import { cn } from "@/lib/utils";

export function KpiCard({
  label, value, hint, icon, className,
}: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("hero-surface rounded-lg border border-border bg-surface p-4 shadow-sm", className)}>
      <div className="flex items-center justify-between text-[12px] font-medium text-fg-muted">
        {label}
        {icon && <span className="text-fg-subtle [&_svg]:size-4">{icon}</span>}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-[12px] text-fg-muted">{hint}</div>}
    </div>
  );
}
