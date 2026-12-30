import "server-only";
import type { EntityType } from "@prisma/client";
import { prisma } from "@/server/db";

const COUNT: Partial<Record<EntityType, (projectId: string, ids: string[]) => Promise<number>>> = {
  SCREEN: (projectId, ids) => prisma.screen.count({ where: { projectId, id: { in: ids } } }),
  API: (projectId, ids) => prisma.api.count({ where: { projectId, id: { in: ids } } }),
};

/** Replaces every link between one record and records of another type. Links count in both directions. */
export async function replaceLinks(projectId: string, from: { type: EntityType; id: string }, toType: EntityType, ids: string[]) {
  const unique = [...new Set(ids)];
  if ((await COUNT[toType]!(projectId, unique)) !== unique.length) throw new Error("Some of those records aren't in this project.");
  await prisma.$transaction([
    prisma.entityLink.deleteMany({ where: { projectId, OR: [{ fromType: from.type, fromId: from.id, toType }, { fromType: toType, toType: from.type, toId: from.id }] } }),
    prisma.entityLink.createMany({ data: unique.map((toId) => ({ projectId, fromType: from.type, fromId: from.id, toType, toId })) }),
  ]);
  return unique.length;
}

/** [aId, bId] for every link between two record types in a project, whichever way it was stored. */
export async function linkPairs(projectId: string, a: EntityType, b: EntityType): Promise<[string, string][]> {
  const links = await prisma.entityLink.findMany({ where: { projectId, OR: [{ fromType: a, toType: b }, { fromType: b, toType: a }] }, select: { fromType: true, fromId: true, toId: true } });
  return links.map((l) => (l.fromType === a ? [l.fromId, l.toId] : [l.toId, l.fromId]));
}

/** Removes what points at a record that is about to be deleted. */
export const cleanupRecord = (projectId: string, type: EntityType, id: string) => [
  prisma.entityLink.deleteMany({ where: { projectId, OR: [{ fromType: type, fromId: id }, { toType: type, toId: id }] } }),
  prisma.comment.deleteMany({ where: { projectId, entityType: type, entityId: id } }),
  prisma.approval.deleteMany({ where: { projectId, entityType: type, entityId: id } }),
];
