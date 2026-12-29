"use client";
import * as React from "react";
import type { EntityType } from "@prisma/client";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { timeAgo } from "@/lib/utils";
import { addComment } from "@/features/comments/actions";

type U = { id: string; name: string | null; email: string; image: string | null };
type C = { id: string; authorId: string; body: string; createdAt: Date | string };

export function CommentsThread({
  projectKey, entityType, entityId, comments, users, me,
}: { projectKey: string; entityType: EntityType; entityId: string; comments: C[]; users: U[]; me: U }) {
  const [list, setList] = React.useState(comments);
  const [text, setText] = React.useState("");
  const [pending, start] = React.useTransition();
  React.useEffect(() => setList(comments), [comments]);
  const who = (id: string) => (id === me.id ? me : users.find((u) => u.id === id));
  const submit = () =>
    start(async () => {
      const body = text.trim();
      if (!body) return;
      const r = await addComment(projectKey, entityType, entityId, body);
      if (r.ok) {
        setList((l) => [...l, { id: r.data.id, authorId: me.id, body, createdAt: r.data.createdAt }]);
        setText("");
      } else toast.error(r.error);
    });
  return (
    <div className="space-y-3">
      {list.length === 0 && <p className="text-[13px] text-fg-muted">No comments yet. Mention a teammate with @firstname.</p>}
      <ul className="space-y-3">
        {list.map((c) => {
          const u = who(c.authorId);
          return (
            <li key={c.id} className="flex gap-2.5">
              <Avatar name={u?.name} email={u?.email} image={u?.image} size={24} />
              <div className="min-w-0 flex-1 rounded-lg bg-bg-subtle px-3 py-2">
                <div className="text-[12px]"><span className="font-medium">{u?.name ?? u?.email ?? "Someone"}</span> <span className="text-fg-subtle">· {timeAgo(c.createdAt)}</span></div>
                <p className="mt-0.5 whitespace-pre-wrap text-[13px]">{c.body}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex items-end gap-2">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a comment…"
          aria-label="Add a comment"
          className="min-h-9 resize-none"
          rows={1}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); }}
        />
        <Button type="button" size="icon" className="size-9 shrink-0" aria-label="Post comment" disabled={pending || !text.trim()} onClick={submit}><Send /></Button>
      </div>
    </div>
  );
}
