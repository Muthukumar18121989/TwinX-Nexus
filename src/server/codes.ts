import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";

/** Next human ID for a project, e.g. TWX-REQ-009. Safe under concurrency (atomic upsert-increment). */
export async function nextCode(projectId: string, projectKey: string, prefix: string, tx: Prisma.TransactionClient = prisma) {
  const c = await tx.idCounter.upsert({
    where: { projectId_prefix: { projectId, prefix } },
    create: { projectId, prefix, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${projectKey}-${prefix}-${String(c.value).padStart(3, "0")}`;
}
