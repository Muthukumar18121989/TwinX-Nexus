// Seeds the "TwinX Platform" demo project plus two smaller projects.
// Each phase extends this seed with data for the modules it adds.
import { PrismaClient, type Role, type DesignStatus, type BuildStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEFAULT_MATRIX, MODULES, ROLES } from "../../src/server/rbac/modules";
import { seedRequirementsSpace } from "./phase2";
import { seedUxModule } from "./phase3";
import { seedBuildModules } from "./phase4";

const prisma = new PrismaClient();
export const DEMO_PASSWORD = "TwinX!demo2026";

const day = 24 * 3600 * 1000;
const ago = (d: number) => new Date(Date.now() - d * day);
const ahead = (d: number) => new Date(Date.now() + d * day);

async function main() {
  // Deploy builds run the seed with SEED_IF_EMPTY=1: seed a fresh database once,
  // and leave an existing one (with real data) untouched on every later deploy.
  if (process.env.SEED_IF_EMPTY === "1" && (await prisma.organization.count()) > 0) {
    // One exception: a database that still holds only an older demo seed (every user is a
    // @twinx.dev demo login and the role-dashboard logins don't exist yet) is re-seeded once,
    // so the role dashboards have data. Any real user in the database stops this.
    const realUsers = await prisma.user.count({ where: { NOT: { email: { endsWith: "@twinx.dev" } } } });
    const hasCurrentDemo = (await prisma.user.count({ where: { email: "head@twinx.dev" } })) > 0;
    if (realUsers > 0 || hasCurrentDemo) {
      console.log("Database already has data; skipping the full seed.");
      // Later phases add their demo data only where it's missing.
      await seedRequirementsSpace(prisma);
      await seedUxModule(prisma);
      await seedBuildModules(prisma);
      return;
    }
    console.log("Older demo data found; refreshing it for role dashboards.");
  }
  console.log("Resetting database…");
  await prisma.$executeRawUnsafe(`
    DO $$ DECLARE r RECORD; BEGIN
      FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations') LOOP
        EXECUTE 'TRUNCATE TABLE "' || r.tablename || '" CASCADE';
      END LOOP;
    END $$;`);

  const org = await prisma.organization.create({
    data: { name: "TwinX", slug: "twinx", aiSettings: { enabled: true, model: "claude-sonnet-5-5", allowActions: true } },
  });

  await prisma.rolePermission.createMany({
    data: MODULES.flatMap((m) => ROLES.map((r) => ({ organizationId: org.id, projectId: null, role: r, module: m, level: DEFAULT_MATRIX[m][r] }))),
  });

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const people: { key: string; name: string; email: string; isAdmin?: boolean; role?: Role }[] = [
    { key: "admin", name: "Muthu Kumar", email: "admin@twinx.dev", isAdmin: true },
    { key: "ba", name: "Priya Raman", email: "ba@twinx.dev", role: "BA" },
    { key: "po", name: "Arjun Mehta", email: "po@twinx.dev", role: "PO" },
    { key: "ux", name: "Sara Lindqvist", email: "ux@twinx.dev", role: "UX" },
    { key: "fe", name: "Kenji Watanabe", email: "fe@twinx.dev", role: "FE" },
    { key: "be", name: "Olu Adebayo", email: "be@twinx.dev", role: "BE" },
    { key: "arch", name: "Elena Petrova", email: "architect@twinx.dev", role: "ARCHITECT" },
    { key: "fe2", name: "Diego Alvarez", email: "fe2@twinx.dev", role: "FE" },
    { key: "ux2", name: "Hana Kim", email: "ux2@twinx.dev", role: "UX" },
    { key: "head", name: "Rajesh Iyer", email: "head@twinx.dev" },
    { key: "pm", name: "Meera Nair", email: "pm@twinx.dev", role: "PM" },
  ];
  const u: Record<string, { id: string }> = {};
  for (const p of people) {
    u[p.key] = await prisma.user.create({
      data: { organizationId: org.id, name: p.name, email: p.email, isAdmin: !!p.isAdmin, isProjectHead: p.key === "head", passwordHash, emailVerified: new Date() },
    });
  }

  // ── Projects ──
  const twx = await prisma.project.create({
    data: {
      organizationId: org.id, key: "TWX", name: "TwinX Platform", phase: "DEVELOPMENT", ownerId: u.po.id, color: "#5b5bd6",
      description: "Digital twin platform for industrial asset monitoring, analytics and field operations.",
    },
  });
  const asm = await prisma.project.create({
    data: {
      organizationId: org.id, key: "ASM", name: "Asset Monitoring", phase: "DESIGN", ownerId: u.po.id, color: "#0e9f6e",
      description: "Real-time telemetry dashboards and alerting for plant assets.",
    },
  });
  const fsa = await prisma.project.create({
    data: {
      organizationId: org.id, key: "FSA", name: "Field Service App", phase: "REQUIREMENTS", ownerId: u.ba.id, color: "#d97706",
      description: "Mobile work orders and offline inspections for technicians.",
    },
  });

  const memberships: [string, string, Role][] = [
    [twx.id, "ba", "BA"], [twx.id, "po", "PO"], [twx.id, "ux", "UX"], [twx.id, "fe", "FE"], [twx.id, "be", "BE"], [twx.id, "arch", "ARCHITECT"], [twx.id, "fe2", "FE"], [twx.id, "ux2", "UX"],
    [asm.id, "po", "PO"], [asm.id, "ux", "UX"], [asm.id, "ux2", "UX"], [asm.id, "fe", "FE"], [asm.id, "be", "BE"],
    [fsa.id, "ba", "BA"], [fsa.id, "po", "PO"], [fsa.id, "ux", "UX"],
    [twx.id, "pm", "PM"], [asm.id, "pm", "PM"], [asm.id, "arch", "ARCHITECT"],
  ];
  await prisma.projectMember.createMany({ data: memberships.map(([projectId, k, role]) => ({ projectId, userId: u[k].id, role })) });

  // Example per-project override: in Asset Monitoring, UX designers can view Backend (org default is None).
  await prisma.rolePermission.create({ data: { organizationId: org.id, projectId: asm.id, role: "UX", module: "BACKEND", level: "VIEW" } });

  // ── Sprints ──
  const sprints = [];
  for (let i = 1; i <= 5; i++) {
    const start = ago(70 - (i - 1) * 14);
    sprints.push(
      await prisma.sprint.create({
        data: {
          projectId: twx.id, name: `Sprint ${i}`, goal: ["Foundations", "Auth & navigation", "Asset views", "Dashboards & alerts", "Reports & polish"][i - 1],
          startDate: start, endDate: new Date(start.getTime() + 13 * day), capacity: 40,
          status: i < 5 ? (i === 4 ? "ACTIVE" : "COMPLETED") : "PLANNED",
        },
      }),
    );
  }
  // Shift so Sprint 4 is the current one.
  await prisma.sprint.update({ where: { id: sprints[3].id }, data: { startDate: ago(6), endDate: ahead(7) } });
  await prisma.sprint.update({ where: { id: sprints[4].id }, data: { startDate: ahead(8), endDate: ahead(21) } });
  await prisma.sprint.create({ data: { projectId: asm.id, name: "Sprint 1", goal: "Telemetry wireframes", startDate: ago(3), endDate: ahead(11), status: "ACTIVE", capacity: 24 } });

  // ── Screens (TwinX Platform) ──
  const screenDefs: [string, string, string, DesignStatus, BuildStatus, number, string, number][] = [
    ["Login", "Auth", "/login", "HANDED_OFF", "DONE", 100, "fe", 1],
    ["Forgot password", "Auth", "/forgot-password", "HANDED_OFF", "DONE", 100, "fe2", 1],
    ["Dashboard", "Home", "/dashboard", "HANDED_OFF", "QA", 90, "fe", 3],
    ["Asset list", "Assets", "/assets", "HANDED_OFF", "DONE", 100, "fe2", 2],
    ["Asset detail", "Assets", "/assets/[id]", "HANDED_OFF", "CODE_REVIEW", 80, "fe", 3],
    ["Asset 3D viewer", "Assets", "/assets/[id]/twin", "APPROVED", "IN_PROGRESS", 45, "fe2", 3],
    ["Alerts", "Monitoring", "/alerts", "HANDED_OFF", "IN_PROGRESS", 60, "fe", 3],
    ["Alert rule editor", "Monitoring", "/alerts/rules/[id]", "IN_REVIEW", "NOT_STARTED", 0, "fe2", 3],
    ["Telemetry explorer", "Monitoring", "/telemetry", "IN_DESIGN", "NOT_STARTED", 0, "fe", 3],
    ["Work orders", "Operations", "/work-orders", "APPROVED", "IN_PROGRESS", 30, "fe2", 3],
    ["Reports", "Analytics", "/reports", "WIREFRAME", "NOT_STARTED", 0, "fe", 4],
    ["User management", "Settings", "/settings/users", "HANDED_OFF", "DONE", 100, "fe2", 2],
    ["Settings", "Settings", "/settings", "IN_REVIEW", "NOT_STARTED", 0, "fe", 4],
    ["Notifications centre", "Home", "/notifications", "WIREFRAME", "NOT_STARTED", 0, "fe2", 4],
  ];
  let n = 0;
  for (const [name, module, route, designStatus, buildStatus, pct, dev, sprintNo] of screenDefs) {
    n++;
    await prisma.screen.create({
      data: {
        projectId: twx.id, code: `TWX-SCR-${String(n).padStart(3, "0")}`, name, module, route, designStatus, buildStatus,
        buildPercent: pct, designerId: n % 2 ? u.ux.id : u.ux2.id, developerId: u[dev].id, sprintId: sprints[sprintNo - 1].id,
        storyPoints: [3, 5, 8][n % 3], readyForDevAt: designStatus === "HANDED_OFF" ? ago(30 - n) : null,
        blockers: name === "Alerts" ? "Waiting on alert severity API (TWX-API-004)" : name === "Asset 3D viewer" ? "3D model export from CAD vendor not delivered" : null,
        startDate: buildStatus === "NOT_STARTED" ? null : ago(20 - n),
        dueDate: buildStatus === "DONE" ? null : ({ Dashboard: ago(2), "Asset detail": ahead(3), "Asset 3D viewer": ago(4), Alerts: ahead(1), "Work orders": ahead(6), "Alert rule editor": ahead(12), "Telemetry explorer": ahead(14), Reports: ahead(25), Settings: ahead(20), "Notifications centre": ahead(26) } as Record<string, Date>)[name] ?? null,
      },
    });
  }
  await prisma.idCounter.create({ data: { projectId: twx.id, prefix: "SCR", value: n } });
  for (const [i, name] of ["Plant overview", "Sensor detail", "Alarm timeline"].entries()) {
    await prisma.screen.create({ data: { projectId: asm.id, code: `ASM-SCR-${String(i + 1).padStart(3, "0")}`, name, designStatus: i === 0 ? "IN_REVIEW" : "WIREFRAME", designerId: u.ux2.id } });
  }
  await prisma.idCounter.create({ data: { projectId: asm.id, prefix: "SCR", value: 3 } });

  // ── Requirements (minimal for Phase 1 KPIs; Phase 2 expands) ──
  const reqs: [string, "APPROVED" | "IN_REVIEW" | "DRAFT" | "CHANGES_REQUESTED"][] = [
    ["Users sign in with SSO or email", "APPROVED"],
    ["Role-based access per project", "APPROVED"],
    ["Asset hierarchy browsing", "APPROVED"],
    ["Real-time alerting on thresholds", "IN_REVIEW"],
    ["3D digital twin view of an asset", "APPROVED"],
    ["Exportable compliance reports", "DRAFT"],
    ["Work order creation from an alert", "IN_REVIEW"],
    ["Audit trail of all changes", "APPROVED"],
    ["Offline mode for field tablets", "CHANGES_REQUESTED"],
    ["Asset health score on the dashboard", "DRAFT"],
  ];
  for (const [i, [title, status]] of reqs.entries()) {
    await prisma.requirement.create({
      data: { projectId: twx.id, code: `TWX-REQ-${String(i + 1).padStart(3, "0")}`, title, status, ownerId: u.ba.id, priority: i < 4 ? "MUST" : "SHOULD" },
    });
  }
  await prisma.idCounter.create({ data: { projectId: twx.id, prefix: "REQ", value: reqs.length } });

  // ── Tasks in the active sprint ──
  // [title, points, status, assignee, due in days (negative = overdue)]
  const taskDefs: [string, number, "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE", string, number | null][] = [
    ["Wire alert API to list", 2, "DONE", "fe", null],
    ["Asset detail tabs", 3, "DONE", "fe", null],
    ["3D viewer camera controls", 5, "IN_PROGRESS", "fe2", -1],
    ["Dashboard KPI tiles", 3, "DONE", "fe", null],
    ["Work order form validation", 2, "IN_PROGRESS", "fe2", 3],
    ["Alert severity endpoint", 5, "BLOCKED", "be", -2],
    ["Telemetry pagination", 3, "TODO", "be", 4],
    ["QA: dashboard regression", 2, "TODO", "fe2", 5],
    ["Alert list keyboard navigation", 2, "IN_PROGRESS", "fe", -1],
    ["Telemetry explorer hi-fi mockups", 3, "IN_PROGRESS", "ux", 2],
    ["Usability test: work orders", 2, "TODO", "ux2", 6],
    ["Acceptance criteria for alert rules", 2, "TODO", "ba", -1],
    ["ADR: time-series storage", 3, "IN_PROGRESS", "arch", 3],
    ["Load test the telemetry API", 3, "BLOCKED", "arch", 5],
  ];
  for (const [i, [title, points, status, who, due]] of taskDefs.entries()) {
    await prisma.task.create({
      data: {
        projectId: twx.id, code: `TWX-TSK-${String(i + 1).padStart(3, "0")}`, title, sprintId: sprints[3].id, points, status,
        assigneeId: u[who].id, dueDate: due === null ? null : due < 0 ? ago(-due) : ahead(due),
      },
    });
  }
  await prisma.idCounter.create({ data: { projectId: twx.id, prefix: "TSK", value: taskDefs.length } });

  // ── APIs (Backend) ──
  const apiDefs: ["GET" | "POST" | "PUT" | "PATCH" | "DELETE", string, "NOT_STARTED" | "IN_PROGRESS" | "CODE_REVIEW" | "QA" | "DONE", string][] = [
    ["GET", "/api/assets", "DONE", "be"],
    ["GET", "/api/assets/{id}", "DONE", "be"],
    ["GET", "/api/alerts", "QA", "be"],
    ["PATCH", "/api/alerts/{id}/severity", "IN_PROGRESS", "be"],
    ["GET", "/api/telemetry", "CODE_REVIEW", "be"],
    ["POST", "/api/work-orders", "IN_PROGRESS", "be"],
    ["GET", "/api/reports/compliance", "NOT_STARTED", "be"],
  ];
  for (const [i, [method, path, status, who]] of apiDefs.entries()) {
    await prisma.api.create({ data: { projectId: twx.id, code: `TWX-API-${String(i + 1).padStart(3, "0")}`, method, path, status, ownerId: u[who].id, environments: status === "DONE" ? ["DEV", "QA", "UAT"] : ["DEV"] } });
  }

  // ── Asset Monitoring sprint work ──
  const asmSprint = await prisma.sprint.findFirstOrThrow({ where: { projectId: asm.id, status: "ACTIVE" } });
  const asmTasks: [string, number, "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE", string, number | null][] = [
    ["Plant overview wireframe review", 2, "DONE", "ux2", null],
    ["Sensor detail layout", 3, "IN_PROGRESS", "ux2", 2],
    ["Telemetry ingestion spike", 5, "IN_PROGRESS", "be", -1],
    ["Chart component evaluation", 3, "TODO", "fe", 5],
    ["Alarm timeline data contract", 2, "BLOCKED", "be", 1],
  ];
  for (const [i, [title, points, status, who, due]] of asmTasks.entries()) {
    await prisma.task.create({ data: { projectId: asm.id, code: `ASM-TSK-${String(i + 1).padStart(3, "0")}`, title, sprintId: asmSprint.id, points, status, assigneeId: u[who].id, dueDate: due === null ? null : due < 0 ? ago(-due) : ahead(due) } });
  }
  await prisma.idCounter.create({ data: { projectId: asm.id, prefix: "TSK", value: asmTasks.length } });

  // ── Field Service App requirements (BA drafts, PO reviews) ──
  for (const [i, [title, status]] of ([["Technicians see today's work orders offline", "IN_REVIEW"], ["Photo capture on inspections", "DRAFT"], ["Sync conflicts resolved by last editor", "CHANGES_REQUESTED"], ["Barcode scan to identify an asset", "IN_REVIEW"]] as const).entries()) {
    await prisma.requirement.create({ data: { projectId: fsa.id, code: `FSA-REQ-${String(i + 1).padStart(3, "0")}`, title, status, ownerId: u.ba.id, priority: "MUST" } });
  }
  await prisma.idCounter.create({ data: { projectId: fsa.id, prefix: "REQ", value: 4 } });

  // ── Defects ──
  const bugs: [string, "CRITICAL" | "HIGH" | "MEDIUM" | "LOW", string, "OPEN" | "IN_PROGRESS" | "REOPENED"][] = [
    ["Dashboard tiles overlap at 1280px", "MEDIUM", "fe", "OPEN"],
    ["Alert list doesn't refresh", "HIGH", "fe", "IN_PROGRESS"],
    ["Login error message not announced to screen readers", "MEDIUM", "fe", "OPEN"],
    ["Telemetry API times out above 10k points", "CRITICAL", "be", "OPEN"],
    ["Asset list sort resets after paging", "LOW", "fe2", "REOPENED"],
  ];
  for (const [i, [title, sev, who, status]] of bugs.entries()) {
    await prisma.defect.create({ data: { projectId: twx.id, code: `TWX-BUG-${String(i + 1).padStart(3, "0")}`, title, severity: sev, assigneeId: u[who].id, status } });
  }

  // ── Releases & deployments ──
  const releases = [
    { version: "v0.8.0", at: ago(30), envs: ["DEV", "QA", "UAT", "PROD"] as const },
    { version: "v0.9.0", at: ago(9), envs: ["DEV", "QA", "UAT"] as const },
    { version: "v0.9.1", at: ago(2), envs: ["DEV", "QA"] as const },
  ];
  for (const r of releases) {
    const rel = await prisma.release.create({
      data: {
        projectId: twx.id, version: r.version, plannedAt: r.at, notes: `Release ${r.version}`,
        // v0.9.1 is waiting on the PO; v0.8.0 and v0.9.0 are fully signed off.
        signOffs: r.version === "v0.9.1" ? { ARCHITECT: { userId: u.arch.id, at: ago(1).toISOString() } } : { PO: { userId: u.po.id, at: r.at.toISOString() }, ARCHITECT: { userId: u.arch.id, at: r.at.toISOString() } },
      },
    });
    for (const [i, env] of r.envs.entries()) {
      await prisma.deployment.create({ data: { projectId: twx.id, releaseId: rel.id, environment: env, status: "SUCCESS", deployedById: u.be.id, deployedAt: new Date(r.at.getTime() + i * day * 0.5) } });
    }
  }
  await prisma.release.create({ data: { projectId: twx.id, version: "v1.0.0", plannedAt: ahead(12), notes: "General availability" } });
  await prisma.release.create({ data: { projectId: asm.id, version: "v0.1.0", plannedAt: ahead(18), notes: "Pilot with one plant" } });

  // ── Activity & notifications ──
  const acts: [string, string, string, number][] = [
    ["po", "APPROVE", "approved TWX-REQ-005 · 3D digital twin view of an asset", 0.1],
    ["ux", "UPDATE", "marked Asset detail as Handed off", 0.3],
    ["fe", "UPDATE", "moved Login to Done", 0.8],
    ["be", "CREATE", "deployed v0.9.1 to QA", 2],
    ["ba", "CREATE", "added TWX-REQ-007 · Work order creation from an alert", 3],
    ["arch", "APPROVE", "signed off release v0.9.0 for UAT", 9],
  ];
  for (const [k, action, summary, d] of acts) {
    await prisma.auditLog.create({ data: { projectId: twx.id, actorId: u[k].id, action, entityType: "Activity", entityId: twx.id, summary, createdAt: ago(d) } });
  }
  await prisma.notification.createMany({
    data: [
      { userId: u.admin.id, projectId: twx.id, kind: "APPROVAL_REQUESTED", title: "TWX-REQ-004 is waiting for review", href: "/p/TWX/requirements", createdAt: ago(0.05) },
      { userId: u.admin.id, projectId: twx.id, kind: "STATUS_CHANGED", title: "Dashboard moved to QA", href: "/p/TWX/frontend", createdAt: ago(0.4) },
      { userId: u.admin.id, projectId: asm.id, kind: "MENTION", title: "Hana mentioned you on Plant overview", href: "/p/ASM/ux", createdAt: ago(1.2), readAt: ago(1) },
      { userId: u.fe.id, projectId: twx.id, kind: "ASSIGNED", title: "You were assigned TWX-BUG-002", href: "/p/TWX/testing", createdAt: ago(0.2) },
      { userId: u.po.id, projectId: twx.id, kind: "APPROVAL_REQUESTED", title: "Alert rule editor is ready for design review", href: "/p/TWX/ux", createdAt: ago(0.3) },
      { userId: u.head.id, projectId: twx.id, kind: "APPROVAL_REQUESTED", title: "Release v0.9.1 is waiting for sign-off", href: "/dashboard", createdAt: ago(0.2) },
      { userId: u.pm.id, projectId: twx.id, kind: "STATUS_CHANGED", title: "Alert severity endpoint is blocked", href: "/p/TWX/sprints", createdAt: ago(0.5) },
    ],
  });

  await seedRequirementsSpace(prisma);
  await seedUxModule(prisma);
  await seedBuildModules(prisma);
  console.log(`Seeded org "${org.name}" with ${people.length} users and 3 projects.`);
  console.log(`Sign in as admin@twinx.dev, head@twinx.dev (Project Head), pm@twinx.dev (Project Manager), or ba@, po@, ux@, fe@, be@, architect@twinx.dev with password ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
