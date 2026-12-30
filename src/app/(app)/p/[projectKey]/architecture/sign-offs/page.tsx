import Link from "next/link";
import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";
import { canApproveTech } from "@/server/rbac/tech";
import { StatusChip } from "@/components/patterns/status-chip";
import { ApprovalActions } from "@/features/dashboard/approval-actions";
import { EmptyLine, Panel } from "@/features/dashboard/ui";
import { upcomingReleases } from "@/features/releases/upcoming";
import { formatDate, timeAgo } from "@/lib/utils";

export const metadata = { title: "Sign-offs" };

function Row({ href, code, title, meta, children }: { href?: string; code: string; title: string; meta: string; children: React.ReactNode }) {
  const text = <><span className="font-mono text-[11px] text-fg-subtle">{code}</span> {title}</>;
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-border py-2.5 last:border-b-0" data-item={code}>
      <div className="min-w-0 flex-1 text-[13px]">{href ? <Link href={href} className="block truncate font-medium hover:text-brand hover:underline">{text}</Link> : <p className="truncate font-medium">{text}</p>}<p className="text-[12px] text-fg-muted">{meta}</p></div>
      {children}
    </li>
  );
}

/** Everything the architect signs off: decisions, API contracts and release readiness. */
export default async function SignOffsPage({ params }: { params: Promise<{ projectKey: string }> }) {
  const ctx = await requirePageAccess((await params).projectKey, "ARCHITECTURE", "VIEW");
  const p = ctx.project.id, key = ctx.project.key, live = !ctx.project.archivedAt;
  const seesApis = atLeast(ctx.access.BACKEND, "VIEW"), seesReleases = atLeast(ctx.access.DEPLOYMENTS, "VIEW");
  const [adrs, apis, releases] = await Promise.all([
    prisma.adr.findMany({ where: { projectId: p, status: "IN_REVIEW" }, orderBy: { updatedAt: "asc" } }),
    seesApis ? prisma.api.findMany({ where: { projectId: p, contractStatus: "IN_REVIEW" }, orderBy: { updatedAt: "asc" } }) : [],
    seesReleases ? prisma.release.findMany({ where: { projectId: p }, include: { deployments: { select: { environment: true, status: true } } }, orderBy: { plannedAt: "asc" } }) : [],
  ]);
  const tech = live && canApproveTech(ctx), signRelease = live && atLeast(ctx.access.DEPLOYMENTS, "APPROVE"), me = ctx.role ?? "HEAD";
  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Panel title="Decisions" count={adrs.length} subtitle="Architecture decisions waiting for sign-off." testId="signoff-decisions">
        {adrs.length ? <ul>{adrs.map((a) => <Row key={a.id} href={`/p/${key}/architecture?open=${a.id}`} code={a.code} title={a.title} meta={`Submitted ${timeAgo(a.updatedAt)}`}>{tech ? <ApprovalActions projectKey={key} kind="adr" id={a.id} label={a.code} /> : <StatusChip status="IN_REVIEW" />}</Row>)}</ul> : <EmptyLine>No decisions are waiting.</EmptyLine>}
      </Panel>
      {seesApis && (
        <Panel title="API contracts" count={apis.length} subtitle="Request and response formats waiting for review." testId="signoff-contracts">
          {apis.length ? <ul>{apis.map((a) => <Row key={a.id} href={`/p/${key}/backend?open=${a.id}`} code={a.code} title={`${a.method} ${a.path}`} meta={a.description ?? `Updated ${timeAgo(a.updatedAt)}`}>{tech ? <ApprovalActions projectKey={key} kind="contract" id={a.id} label={a.code} /> : <StatusChip status="IN_REVIEW" />}</Row>)}</ul> : <EmptyLine>No contracts are waiting.</EmptyLine>}
        </Panel>
      )}
      {seesReleases && (
        <Panel title="Release readiness" subtitle="Upcoming releases need the Architect and the Product Owner." testId="signoff-releases" className="xl:col-span-2">
          {upcomingReleases(releases).length ? (
            <ul>
              {upcomingReleases(releases).map((r) => {
                const signed = (r.signOffs ?? {}) as Record<string, unknown>;
                return (
                  <Row key={r.id} code={r.version} title={r.notes && r.notes !== `Release ${r.version}` ? r.notes : "Release"} meta={r.plannedAt ? `Planned ${formatDate(r.plannedAt, { day: "numeric", month: "short", year: "numeric" })}` : "Not scheduled"}>
                    <StatusChip status={signed.ARCHITECT ? "DONE" : "NOT_STARTED"} label="Architect" /><StatusChip status={signed.PO ? "DONE" : "NOT_STARTED"} label="Product Owner" />
                    {signRelease && !signed[me] && <ApprovalActions projectKey={key} kind="release" id={r.id} label={r.version} />}
                  </Row>
                );
              })}
            </ul>
          ) : <EmptyLine>No releases are coming up.</EmptyLine>}
        </Panel>
      )}
    </div>
  );
}
