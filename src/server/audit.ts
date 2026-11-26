import "server-only";
import { prisma } from "@/server/db";

type AuditInput = {
  actorId: string;
  projectId?: string | null;
  action: "CREATE" | "UPDATE" | "DELETE" | "APPROVE" | "ARCHIVE" | "RESTORE" | "INVITE" | "PERMISSION_CHANGE" | "ROLE_CHANGE" | "LOGIN";
  entityType: string;
  entityId: string;
  summary?: string;
  before?: unknown;
  after?: unknown;
};

/** Keep only the fields that changed so before/after stay readable. */
export function diff(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  if (!before || !after) return { before, after };
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (k === "updatedAt") continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
      b[k] = before[k];
      a[k] = after[k];
    }
  }
  return { before: b, after: a };
}

export async function audit(input: AuditInput) {
  await prisma.auditLog.create({
    data: {
      actorId: input.actorId,
      projectId: input.projectId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary,
      before: (input.before ?? undefined) as object | undefined,
      after: (input.after ?? undefined) as object | undefined,
    },
  });
}
