import Link from "next/link";
import { BadgeCheck, Ban, Clock, FolderKanban, Inbox } from "lucide-react";
import type { Role } from "@prisma/client";
import { requireUser } from "@/server/auth/session";
import { ROLE_LABEL } from "@/server/rbac/modules";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/patterns/empty-state";
import { loadDashboard, type Dashboard, type Person } from "@/features/dashboard/queries";
import {
  ActivityCard, BreakdownCard, FlagRow, ItemListPanel, MyProjectsCard, PortfolioCard, ReleasesCard, SprintHealthCard,
  WorkloadCard, rank, type Flag,
} from "@/features/dashboard/widgets";
import { ApprovalsPanel, GroupedItemsPanel } from "@/features/dashboard/panels";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const d = await loadDashboard(user);
  const people: Record<string, Person> = Object.fromEntries(d.people.map((p) => [p.id, p]));
  const first = (user.name ?? user.email).split(" ")[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const roleLine = d.isHead
    ? user.isAdmin && !user.isProjectHead ? "Admin · all projects" : "Project Head · all projects"
    : d.projects.filter((p) => p.myRole).map((p) => `${ROLE_LABEL[p.myRole!]} in ${p.name}`).join(" · ");

  return (
    <main className="min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="hero-surface -mx-4 mb-6 rounded-xl border border-border px-6 py-7 sm:mx-0">
          <p className="text-[13px] font-medium text-fg-muted">{greeting}, {first}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight" data-testid="dashboard-title">
            {d.isHead ? "Portfolio dashboard" : d.roles.includes("PM") ? "Delivery dashboard" : "My work"}
          </h1>
          <p className="mt-1 text-sm text-fg-muted" data-testid="role-line">{roleLine || "You're not on any project yet"}</p>
        </div>

        {d.projects.length === 0 ? (
          <EmptyState
            title="You're not on a project yet"
            description={user.isAdmin ? "Create a project, then add your team with their roles." : "An admin needs to add you to a project. Your dashboard fills in once you're on one."}
            action={user.isAdmin && <Button asChild><Link href="/admin/projects?new=1">Create project</Link></Button>}
          />
        ) : d.isHead ? (
          <HeadDashboard d={d} people={people} />
        ) : (
          <MemberDashboard d={d} people={people} />
        )}
      </div>
    </main>
  );
}

function HeadDashboard({ d, people }: { d: Dashboard; people: Record<string, Person> }) {
  const blocked = rank(d.items.filter((i) => i.blocked || i.overdue));
  const flags: Flag[] = [
    { key: "projects", label: "Active projects", value: d.projects.length, hint: `${d.projects.filter((p) => p.sprint).length} with a sprint running`, icon: <FolderKanban />, tone: "brand", href: "/projects" },
    { key: "approvals", label: "Pending approvals", value: d.approvals.length, hint: "Requirements, designs, technical items, releases", icon: <BadgeCheck />, tone: "brand", href: "#approvals" },
    { key: "blocked", label: "Blocked items", value: d.items.filter((i) => i.blocked).length, hint: "Across all projects", icon: <Ban />, tone: "danger", href: "#attention" },
    { key: "overdue", label: "Overdue items", value: d.items.filter((i) => i.overdue).length, hint: "Past their due date", icon: <Clock />, tone: "warning", href: "#attention" },
  ];
  return (
    <div className="space-y-5">
      <FlagRow flags={flags} />
      <PortfolioCard projects={d.projects} />
      <div className="grid gap-5 xl:grid-cols-2">
        <ApprovalsPanel approvals={d.approvals} people={people} />
        <GroupedItemsPanel id="attention" title="Blocked and overdue" subtitle="Everything stuck or late, grouped by project." items={blocked} people={people} empty="Nothing is blocked or overdue." testId="attention" />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <WorkloadCard rows={d.workload} title="Who is involved" />
        <SprintHealthCard sprints={d.sprintHealth} />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <ReleasesCard releases={d.releases} />
        <ActivityCard activity={d.activity} />
      </div>
    </div>
  );
}

function MemberDashboard({ d, people }: { d: Dashboard; people: Record<string, Person> }) {
  const mine = d.myItems;
  const waiting = mine.filter((i) => i.actionable && !i.blocked);
  const flags: Flag[] = [
    { key: "waiting", label: "Waiting on you", value: waiting.length, hint: "Open work in your hands", icon: <Inbox />, tone: "brand", href: "#my-work" },
    { key: "approvals", label: "Approvals", value: d.approvals.length, hint: d.approvals.length ? "Items you can approve" : "Nothing to approve", icon: <BadgeCheck />, tone: "brand", href: "#approvals" },
    { key: "blocked", label: "Blocked", value: mine.filter((i) => i.blocked).length, hint: "Your items that are stuck", icon: <Ban />, tone: "danger", href: "#my-work" },
    { key: "overdue", label: "Overdue", value: mine.filter((i) => i.overdue).length, hint: "Your items past due", icon: <Clock />, tone: "warning", href: "#my-work" },
  ];
  const has = (r: Role) => d.roles.includes(r);
  const projectsWith = (r: Role) => new Set(d.projects.filter((p) => p.myRole === r).map((p) => p.id));
  const pmIds = new Set(d.pmProjectIds);
  const pmAttention = rank(d.items.filter((i) => pmIds.has(i.projectId) && (i.blocked || i.overdue)));
  const archIds = projectsWith("ARCHITECT");
  const seriousBugs = d.items.filter((i) => i.kind === "defect" && archIds.has(i.projectId) && (i.severity === "CRITICAL" || i.severity === "HIGH"));
  const poIds = projectsWith("PO");
  // Empty "My work" drops below the role panels (e.g. a PM with nothing assigned leads with sprint health).
  const myWork = <ItemListPanel id="my-work" title="My work" subtitle="Assigned to you. Blocked and overdue items come first." items={rank(mine)} empty="Nothing is assigned to you right now." max={10} testId="my-work" />;

  return (
    <div className="space-y-5">
      <FlagRow flags={flags} />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-5">
          {mine.length > 0 && myWork}
          {d.approvals.length > 0 && <ApprovalsPanel approvals={d.approvals} people={people} />}

          {has("PM") && (
            <>
              <SprintHealthCard sprints={d.sprintHealth.filter((s) => d.projects.some((p) => p.key === s.projectKey && pmIds.has(p.id)))} />
              <GroupedItemsPanel title="Blocked and overdue in your projects" subtitle="Anyone's work that is stuck or late, grouped by project." items={pmAttention} people={people} empty="Nothing is blocked or overdue." testId="pm-attention" />
              <WorkloadCard rows={d.workload} />
            </>
          )}
          {has("PO") && (
            <BreakdownCard title="Requirements pipeline" subtitle="Open requirements in the projects you own." items={d.items.filter((i) => i.kind === "requirement" && poIds.has(i.projectId))} statuses={["DRAFT", "IN_REVIEW", "CHANGES_REQUESTED"]} testId="po-pipeline" />
          )}
          {has("BA") && (
            <BreakdownCard title="My requirements" subtitle="Requirements you own that aren't approved yet." items={mine.filter((i) => i.kind === "requirement")} statuses={["DRAFT", "IN_REVIEW", "CHANGES_REQUESTED"]} testId="ba-requirements" />
          )}
          {has("UX") && (
            <BreakdownCard title="My designs" subtitle="Screens you design that haven't been handed off." items={mine.filter((i) => i.kind === "design")} statuses={["WIREFRAME", "IN_DESIGN", "IN_REVIEW", "APPROVED"]} testId="ux-designs" />
          )}
          {has("FE") && (
            <BreakdownCard title="My screens in build" subtitle="Frontend build status of screens assigned to you." items={mine.filter((i) => i.kind === "build")} statuses={["NOT_STARTED", "IN_PROGRESS", "CODE_REVIEW", "QA"]} testId="fe-builds" />
          )}
          {has("BE") && (
            <BreakdownCard title="My APIs" subtitle="Endpoints you own that aren't done." items={mine.filter((i) => i.kind === "api")} statuses={["NOT_STARTED", "IN_PROGRESS", "CODE_REVIEW", "QA"]} testId="be-apis" />
          )}
          {has("ARCHITECT") && (
            <ItemListPanel title="Critical and high bugs" subtitle="Serious open defects in your projects." items={seriousBugs} people={people} empty="No critical or high bugs open." testId="arch-bugs" />
          )}
          {(has("PM") || has("ARCHITECT") || has("PO")) && <ReleasesCard releases={d.releases.filter((r) => d.projects.some((p) => p.key === r.projectKey && p.myRole && ["PM", "ARCHITECT", "PO"].includes(p.myRole)))} />}
          {mine.length === 0 && myWork}
        </div>
        <div className="min-w-0 space-y-5">
          <MyProjectsCard projects={d.projects} />
          <ActivityCard activity={d.activity} />
        </div>
      </div>
    </div>
  );
}
