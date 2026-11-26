import { cn } from "@/lib/utils";

/** Empty state with a small line illustration drawn from tokens (works in both themes). */
export function EmptyState({
  title, description, action, className, icon,
}: { title: string; description?: string; action?: React.ReactNode; className?: string; icon?: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-bg-subtle px-6 py-14 text-center", className)}>
      <svg width="120" height="84" viewBox="0 0 120 84" fill="none" aria-hidden className="mb-5">
        <rect x="14" y="14" width="76" height="56" rx="8" fill="var(--surface)" stroke="var(--border-strong)" />
        <rect x="24" y="26" width="34" height="5" rx="2.5" fill="var(--border-strong)" />
        <rect x="24" y="37" width="52" height="4" rx="2" fill="var(--border)" />
        <rect x="24" y="46" width="44" height="4" rx="2" fill="var(--border)" />
        <rect x="24" y="55" width="28" height="4" rx="2" fill="var(--border)" />
        <rect x="40" y="6" width="68" height="50" rx="8" fill="var(--surface)" stroke="var(--brand)" strokeOpacity=".5" transform="rotate(6 74 31)" />
        <circle cx="96" cy="58" r="13" fill="var(--brand-soft)" stroke="var(--brand)" />
        <path d="M91 58h10M96 53v10" stroke="var(--brand)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      {icon}
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-[13px] text-fg-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
