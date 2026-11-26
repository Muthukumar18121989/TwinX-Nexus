import Link from "next/link";
import { CheckCircle2, Bug, CalendarClock, Monitor, Rocket, FileCheck2 } from "lucide-react";
import { requirePageAccess } from "@/server/rbac/access";
import { projectDb, prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { PageHeader } from "@/components/patterns/page-header";
import { KpiCard } from "@/components/patterns/kpi-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { StatusChip } from "@/components/patterns/status-chip";
import { ProgressBar } from "@/components/patterns/progress";
import { EmptyState } from "@/components/patterns/empty-state";
import { formatDate, timeAgo } from "@/lib/utils";

export const metadata = { title: "Overview" };

export default async function OverviewPage({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  const ctx = await requirePageAccess(projectKey);
  const db = projectDb(ctx.project.id);
  const can = (m: keyof typeof ctx.access) => atLeast(ctx.access[m], "VIEW");

  const [project, reqTotal, reqApproved, screens, sprint, openBugs, nextRelease, activity] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: ctx.project.id } }),
    can("REQUIREMENTS") ? db.requirement.count() : null,
    can("REQUIREMENTS") ? db.requirement.count({ where: { status: "APPROVED" } }) : null,
    can("UX") || can("FRONTEND") ? db.screen.findMany({ select: { designStatus: true, buildStatus: true } }) : null,
    can("SPRINTS") ? db.sprint.findFirst({ where: { status: "ACTIVE" }, include: { tasks: { select: { status: true, points: true } } } }) : null,
    can("TESTING") ? db.defect.count({ where: { status: { in: ["OPEN", "IN_PROGRESS", "REOPENED"] } } }) : null,
    can("DEPLOYMENTS") ? db.release.findFirst({ where: { plannedAt: { gte: new Date() } }, orderBy: { plannedAt: "asc" } }) : null,
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 12 }),
  ]);
  const actors = new Map((await prisma.user.findMany({ where: { id: { in: activity.map((a) => a.actorId) } }, select: { id: true, name: true, email: true, image: true } })).map((u) => [u.id, u]));

  const designed = screens?.filter((s) => s.designStatus === "APPROVED" || s.designStatus === "HANDED_OFF").length ?? 0;
  const built = screens?.filter((s) => s.buildStatus === "DONE").length ?? 0;
  const pts = sprint?.tasks.reduce((n, t) => n + (t.points ?? 0), 0) ?? 0;
  const donePts = sprint?.tasks.filter((t) => t.status === "DONE").reduce((n, t) => n + (t.points ?? 0), 0) ?? 0;

  return (
    <>
      <PageHeader
        title={project.name}
        description={project.description ?? undefined}
        actions={<StatusChip status={project.phase} />}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {reqTotal !== null && (
          <KpiCard label="Requirements approved" icon={<FileCheck2 />} value={<>{reqApproved}<span className="text-base text-fg-subtle">/{reqTotal}</span></>} hint={reqTotal ? `${Math.round(((reqApproved ?? 0) / reqTotal) * 100)}% approved` : "None yet"} />
        )}
        {screens && (
          <KpiCard label="Screens designed → built" icon={<Monitor />} value={<>{designed}<span className="mx-1 text-base text-fg-subtle">→</span>{built}</>} hint={`of ${screens.length} screens`} />
        )}
        {can("SPRINTS") && (
          <KpiCard
            label="Current sprint"
            icon={<CalendarClock />}
            value={sprint ? `${pts ? Math.round((donePts / pts) * 100) : 0}%` : "—"}
            hint={sprint ? `${sprint.name} · ends ${formatDate(sprint.endDate)}` : "No active sprint"}
          />
        )}
        {openBugs !== null && <KpiCard label="Open bugs" icon={<Bug />} value={openBugs} hint={openBugs ? "Across all screens" : "Nothing open"} />}
        {can("DEPLOYMENTS") && (
          <KpiCard label="Next release" icon={<Rocket />} value={<span className="font-mono text-xl">{nextRelease?.version ?? "—"}</span>} hint={nextRelease?.plannedAt ? `Planned ${formatDate(nextRelease.plannedAt)}` : "Nothing scheduled"} />
        )}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>End-to-end pipeline</CardTitle>
              <p className="mt-0.5 text-[13px] text-fg-muted">Requirement → UX → FE → BE → Tested → Deployed for every screen.</p>
            </div>
          </CardHeader>
          <CardContent>
            {screens && screens.length > 0 ? (
              <div className="space-y-3">
                <div>
                  <div className="mb-1 flex justify-between text-[12px] text-fg-muted"><span>Design approved or handed off</span><span className="tabular-nums">{designed}/{screens.length}</span></div>
                  <ProgressBar value={(designed / screens.length) * 100} label="Design progress" />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[12px] text-fg-muted"><span>Frontend done</span><span className="tabular-nums">{built}/{screens.length}</span></div>
                  <ProgressBar value={(built / screens.length) * 100} label="Build progress" />
                </div>
                <p className="pt-2 text-[12px] text-fg-subtle">The per-screen pipeline table with a status chip for each stage arrives with Phase 5.</p>
              </div>
            ) : (
              <EmptyState title="No screens yet" description="Screens appear here once UX adds them or they’re imported from GitHub." className="py-10" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Activity</CardTitle>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-fg-muted">No activity yet.</p>
            ) : (
              <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-px before:bg-border">
                {activity.map((a) => {
                  const u = actors.get(a.actorId);
                  return (
                    <li key={a.id} className="relative flex gap-3">
                      <Avatar name={u?.name} email={u?.email} image={u?.image} size={24} />
                      <div className="min-w-0 text-[13px]">
                        <span className="font-medium">{u?.name ?? "Someone"}</span> <span className="text-fg-muted">{a.summary ?? a.action.toLowerCase()}</span>
                        <div className="text-[12px] text-fg-subtle">{timeAgo(a.createdAt)}</div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {ctx.user.isAdmin && (
              <Link href="/admin/audit" className="mt-4 inline-flex items-center gap-1 text-[12px] text-brand hover:underline">
                <CheckCircle2 className="size-3.5" /> Full audit log
              </Link>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
