"use client";
import * as React from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn, timeAgo } from "@/lib/utils";

type N = { id: string; title: string; href: string | null; kind: string; readAt: string | null; createdAt: string; projectKey: string | null };

/** Polls every 20 s; swap for SSE/websocket later without changing the UI. */
export function NotificationsBell() {
  const [items, setItems] = React.useState<N[]>([]);
  const unread = items.filter((n) => !n.readAt).length;

  const load = React.useCallback(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setItems(d.items ?? []))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 20000);
    return () => clearInterval(t);
  }, [load]);

  const markAll = async () => {
    setItems((xs) => xs.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })));
    await fetch("/api/notifications", { method: "POST", body: JSON.stringify({ all: true }) });
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} className="relative">
          <Bell />
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-semibold text-brand-fg">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <span className="text-sm font-semibold">Notifications</span>
          {unread > 0 && (
            <Button variant="ghost" size="sm" className="h-7" onClick={markAll}>
              <CheckCheck /> Mark all read
            </Button>
          )}
        </div>
        <ul className="max-h-96 overflow-y-auto py-1">
          {items.length === 0 && <li className="px-4 py-10 text-center text-[13px] text-fg-muted">You’re all caught up.</li>}
          {items.map((n) => (
            <li key={n.id}>
              <Link
                href={n.href ?? "#"}
                className="flex gap-3 px-4 py-2.5 hover:bg-surface-hover"
                onClick={() => fetch("/api/notifications", { method: "POST", body: JSON.stringify({ id: n.id }) })}
              >
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-brand")} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-[13px]", !n.readAt && "font-medium")}>{n.title}</span>
                  <span className="text-[12px] text-fg-subtle">
                    {n.projectKey ? `${n.projectKey} · ` : ""}
                    {timeAgo(n.createdAt)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
