import "server-only";
import { prisma } from "@/server/db";

/**
 * Overall progress = share of pipeline stages done across all screens.
 * Stages per screen: design handed off, build done, tested (no open defects + build in QA/Done), deployed (in a PROD release).
 * Phase 1 uses design + build; later phases add test and deploy signals.
 */
export async function getProjectSummaries(projectIds: string[]) {
  if (!projectIds.length) return new Map<string, Summary>();
  const [screens, sprints, deployments] = await Promise.all([
    prisma.screen.groupBy({ by: ["projectId", "designStatus", "buildStatus"], where: { projectId: { in: projectIds } }, _count: true }),
    prisma.sprint.findMany({ where: { projectId: { in: projectIds }, status: "ACTIVE" }, select: { projectId: true, name: true, endDate: true } }),
    prisma.deployment.findMany({
      where: { projectId: { in: projectIds } },
      orderBy: { deployedAt: "desc" },
      distinct: ["projectId"],
      include: { release: { select: { version: true } } },
    }),
  ]);
  const out = new Map<string, Summary>();
  for (const id of projectIds) out.set(id, { screensTotal: 0, screensDesigned: 0, screensBuilt: 0, progress: 0, sprint: null, lastDeployment: null });
  for (const g of screens) {
    const s = out.get(g.projectId)!;
    s.screensTotal += g._count;
    if (g.designStatus === "APPROVED" || g.designStatus === "HANDED_OFF") s.screensDesigned += g._count;
    if (g.buildStatus === "DONE") s.screensBuilt += g._count;
  }
  for (const s of out.values()) s.progress = s.screensTotal ? Math.round(((s.screensDesigned + s.screensBuilt) / (2 * s.screensTotal)) * 100) : 0;
  for (const sp of sprints) out.get(sp.projectId)!.sprint = { name: sp.name, endDate: sp.endDate };
  for (const d of deployments)
    out.get(d.projectId)!.lastDeployment = { version: d.release.version, environment: d.environment, status: d.status, at: d.deployedAt };
  return out;
}

export type Summary = {
  screensTotal: number;
  screensDesigned: number;
  screensBuilt: number;
  progress: number;
  sprint: { name: string; endDate: Date } | null;
  lastDeployment: { version: string; environment: string; status: string; at: Date } | null;
};
