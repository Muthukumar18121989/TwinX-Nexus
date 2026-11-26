import { cn } from "@/lib/utils";
import { STATUS, TONE_CLASS, type Tone } from "@/lib/status";
import { CircleHelp } from "lucide-react";

export function StatusChip({ status, label, tone, className }: { status: string; label?: string; tone?: Tone; className?: string }) {
  const def = STATUS[status] ?? { label: status, tone: "neutral" as Tone, icon: CircleHelp };
  const Icon = def.icon;
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full pl-1.5 pr-2 text-[12px] font-medium",
        TONE_CLASS[tone ?? def.tone],
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden strokeWidth={2.25} />
      {label ?? def.label}
    </span>
  );
}

export function Pill({ children, tone = "neutral", className }: { children: React.ReactNode; tone?: Tone; className?: string }) {
  return (
    <span className={cn("inline-flex h-[22px] items-center rounded-md px-1.5 text-[12px] font-medium", TONE_CLASS[tone], className)}>
      {children}
    </span>
  );
}
