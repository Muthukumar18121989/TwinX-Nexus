import "server-only";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"] });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

/**
 * Models that are owned by a project. projectDb() injects projectId into every
 * read and write on these, so a forgotten filter cannot leak data across projects.
 */
const PROJECT_SCOPED = new Set([
  "ProjectMember", "IdCounter", "Folder", "Document", "DocumentVersion", "Requirement", "Epic",
  "Feature", "UserStory", "PrdDoc", "RequirementRevision", "IANode", "UserFlow", "Screen", "Component", "ScreenVersion", "BuildShot", "ScreenComponent",
  "RepoConnection", "RepoSyncRun", "Api", "Service", "Adr", "Diagram", "TechItem", "Sprint", "Task",
  "TestCase", "TestRun", "Defect", "Release", "Deployment", "EntityLink", "Comment", "Attachment",
  "Approval", "AuditLog", "Notification", "SavedView", "AIConversation", "Embedding",
]);

const WHERE_OPS = new Set([
  "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy",
  "updateMany", "deleteMany", "findUnique", "findUniqueOrThrow", "update", "delete", "upsert",
]);

export function projectDb(projectId: string) {
  if (!projectId) throw new Error("projectDb requires a projectId");
  return prisma.$extends({
    name: "project-isolation",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!model || !PROJECT_SCOPED.has(model)) return query(args);
          const a = (args ?? {}) as Record<string, unknown>;
          if (WHERE_OPS.has(operation)) {
            if (operation.startsWith("findUnique") || operation === "update" || operation === "delete" || operation === "upsert") {
              // Unique lookups can't take extra filters, so verify ownership afterwards / via extended where.
              a.where = { ...(a.where as object), projectId };
            } else {
              a.where = { AND: [a.where ?? {}, { projectId }] };
            }
          }
          if (operation === "create") a.data = { ...(a.data as object), projectId };
          if (operation === "createMany" || operation === "createManyAndReturn") {
            const d = a.data as object | object[];
            a.data = Array.isArray(d) ? d.map((r) => ({ ...r, projectId })) : { ...d, projectId };
          }
          if (operation === "upsert") a.create = { ...(a.create as object), projectId };
          return query(a as typeof args);
        },
      },
    },
  });
}

export type ProjectDb = ReturnType<typeof projectDb>;
