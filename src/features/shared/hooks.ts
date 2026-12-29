"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

type Res<T> = { ok: true; data?: T } | { ok: false; error: string };

/** Runs a server action: shows its error or a success message, then refreshes the page data. */
export function useAct() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const act = <T,>(fn: () => Promise<Res<T>>, done?: string, after?: (data: T | undefined) => void) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false as const, error: "Something went wrong. Check your connection and try again." }));
      if (!r.ok) return void toast.error(r.error);
      if (done) toast.success(done);
      // Together, so a form doesn't flash its old values before the fresh ones arrive.
      React.startTransition(() => after?.(r.data));
      // On its own: Next.js drops a refresh that starts in the same transition as a URL change made by `after`.
      setTimeout(() => router.refresh());
    });
  return { pending, act };
}

/** Form state that only remembers what the user touched, so refreshed server values show through. */
export function usePatch<T extends object>(base: T) {
  const [patch, setPatch] = React.useState<Partial<T>>({});
  const changed = Object.fromEntries(Object.entries(patch).filter(([k, v]) => v !== base[k as keyof T])) as Partial<T>;
  return { v: { ...base, ...patch } as T, set: (p: Partial<T>) => setPatch((x) => ({ ...x, ...p })), changed, dirty: Object.keys(changed).length > 0, reset: () => setPatch({}) };
}

/** Keeps the open record in the URL, so a drawer can be linked to. */
export function useOpenParam(initial: string | null) {
  const [open, setState] = React.useState(initial);
  // A search result or notification can point at another record on the page that's already showing.
  React.useEffect(() => setState(initial), [initial]);
  const setOpen = React.useCallback((id: string | null) => {
    setState(id);
    const url = new URL(window.location.href);
    if (id && id !== "new") url.searchParams.set("open", id); else url.searchParams.delete("open");
    window.history.replaceState(null, "", url);
  }, []);
  return [open, setOpen] as const;
}
