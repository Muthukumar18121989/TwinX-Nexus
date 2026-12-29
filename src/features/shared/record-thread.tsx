"use client";
import * as React from "react";
import type { EntityType } from "@prisma/client";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { getThread } from "@/features/comments/actions";
import { timeAgo } from "@/lib/utils";
import { CommentsThread } from "./comments-thread";
import { DrawerSection } from "./section";

/** Comments and recent activity at the end of a drawer. `version` reloads it after the record changes. */
export function RecordThread({ projectKey, entityType, entityId, version }: { projectKey: string; entityType: EntityType; entityId: string; version?: string | number }) {
  const [t, setT] = React.useState<Awaited<ReturnType<typeof getThread>> | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    getThread(projectKey, entityType, entityId).then((r) => { if (live) { setT(r); setFailed(false); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [projectKey, entityType, entityId, version]);
  if (failed) return <p className="text-[13px] text-fg-muted">Comments and activity couldn’t be loaded.</p>;
  if (!t) return <Skeleton className="h-20" />;
  const who = (id: string) => t.users.find((u) => u.id === id);
  return (
    <>
      <DrawerSection title="Comments" count={t.comments.length}><CommentsThread projectKey={projectKey} entityType={entityType} entityId={entityId} comments={t.comments} users={t.users} me={t.me} /></DrawerSection>
      <DrawerSection title="Activity">
        {t.activity.length ? <ol className="space-y-2.5">{t.activity.map((a) => { const u = who(a.actorId); return <li key={a.id} className="flex gap-2 text-[13px]"><Avatar name={u?.name} email={u?.email} image={u?.image} size={20} /><p className="min-w-0"><span className="font-medium">{u?.name ?? "Someone"}</span> {a.summary} <span className="text-fg-subtle">{timeAgo(a.createdAt)}</span></p></li>; })}</ol> : <p className="text-[13px] text-fg-subtle">Nothing yet.</p>}
      </DrawerSection>
    </>
  );
}
