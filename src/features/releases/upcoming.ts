/**
 * A release is still upcoming until it reaches PROD, or until a later release of the same project has
 * started deploying (it was superseded, e.g. v0.9.0 replaced by v0.9.1).
 */
export function upcomingReleases<T extends { id: string; projectId: string; plannedAt: Date | null; deployments: { environment: string; status: string }[] }>(releases: T[]): T[] {
  return releases.filter((r) => {
    if (r.deployments.some((d) => d.environment === "PROD" && d.status === "SUCCESS")) return false;
    return !releases.some((o) => o.projectId === r.projectId && o.id !== r.id && (o.plannedAt?.getTime() ?? 0) > (r.plannedAt?.getTime() ?? 0) && o.deployments.length > 0);
  });
}
