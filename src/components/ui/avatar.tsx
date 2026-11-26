"use client";
import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { cn, initials } from "@/lib/utils";

const PALETTE = [
  "bg-[oklch(0.9_0.06_272)] text-[oklch(0.35_0.15_272)]",
  "bg-[oklch(0.9_0.07_155)] text-[oklch(0.35_0.1_155)]",
  "bg-[oklch(0.92_0.07_75)] text-[oklch(0.4_0.1_60)]",
  "bg-[oklch(0.9_0.06_25)] text-[oklch(0.4_0.14_25)]",
  "bg-[oklch(0.9_0.06_220)] text-[oklch(0.38_0.11_230)]",
  "bg-[oklch(0.9_0.06_320)] text-[oklch(0.4_0.14_320)]",
];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function Avatar({
  name, email, image, size = 28, className,
}: { name?: string | null; email?: string | null; image?: string | null; size?: number; className?: string }) {
  const key = email || name || "?";
  return (
    <AvatarPrimitive.Root
      className={cn("inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full ring-2 ring-surface", className)}
      style={{ width: size, height: size }}
      title={name || email || undefined}
    >
      {image && <AvatarPrimitive.Image src={image} alt="" className="size-full object-cover" />}
      <AvatarPrimitive.Fallback
        className={cn("flex size-full items-center justify-center font-semibold", PALETTE[hash(key) % PALETTE.length])}
        style={{ fontSize: Math.max(8, size * 0.36), letterSpacing: "-0.02em" }}
      >
        {initials(name, email)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}

export function AvatarStack({
  people, max = 4, size = 24,
}: { people: { name?: string | null; email?: string | null; image?: string | null }[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <div className="flex items-center -space-x-1.5">
      {shown.map((p, i) => (
        <Avatar key={i} {...p} size={size} />
      ))}
      {rest > 0 && (
        <span
          className="inline-flex items-center justify-center rounded-full bg-neutral-soft font-medium text-fg-muted ring-2 ring-surface"
          style={{ width: size, height: size, fontSize: size * 0.38 }}
        >
          +{rest}
        </span>
      )}
    </div>
  );
}
