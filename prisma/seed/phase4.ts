// Phase 4 demo data for the Frontend, Backend and Architecture modules: build checklists and screenshots,
// API contracts, services, decisions, diagrams and the four registers. Additive and idempotent: runs once,
// only while the TWX project has none of it, and never overwrites a value someone has already filled in.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import type { ApprovalState, Prisma, PrismaClient, TestResult } from "@prisma/client";

const ago = (d: number) => new Date(Date.now() - d * 24 * 3600 * 1000);
const CHECKS = ["uiBuilt", "responsive", "apiIntegrated", "unitTests", "a11y", "designQa"];

// [screen, branch, checks ticked]
const BUILDS: [string, string, string[]][] = [
  ["Login", "feature/login", CHECKS],
  ["Forgot password", "feature/forgot-password", CHECKS],
  ["Asset list", "feature/asset-list", CHECKS],
  ["User management", "feature/user-management", CHECKS],
  ["Dashboard", "feature/dashboard", ["uiBuilt", "responsive", "apiIntegrated", "unitTests", "a11y"]],
  ["Asset detail", "feature/asset-detail", ["uiBuilt", "responsive", "apiIntegrated", "unitTests"]],
  ["Asset 3D viewer", "feature/asset-3d-viewer", ["uiBuilt", "apiIntegrated"]],
  ["Alerts", "feature/alerts", ["uiBuilt", "responsive", "unitTests"]],
  ["Work orders", "feature/work-orders", ["uiBuilt", "responsive"]],
];

const str = { type: "string" }, num = { type: "number" };
const obj = (properties: Prisma.InputJsonObject, required?: string[]): Prisma.InputJsonObject => ({ type: "object", properties, ...(required && { required }) });
const list = (items: Prisma.InputJsonObject) => obj({ items: { type: "array", items }, nextCursor: { type: ["string", "null"] } });
const asset = obj({ id: str, tag: str, name: str, area: str, health: num, status: { enum: ["healthy", "warning", "critical", "offline"] } }, ["id", "tag", "name"]);
const alert = obj({ id: str, assetId: str, severity: { enum: ["info", "warning", "critical"] }, message: str, raisedAt: { type: "string", format: "date-time" } }, ["id", "assetId", "severity"]);

type ApiDef = { path: string; service: string; text: string; req?: Prisma.InputJsonObject; res?: Prisma.InputJsonObject; screens: string[]; sprint: number; test: TestResult; state: ApprovalState };
const APIS: ApiDef[] = [
  { path: "GET /api/assets", service: "Asset service", text: "Lists the assets the user can see, 50 at a time. An exact tag match comes first.", res: list(asset), screens: ["Asset list", "Dashboard"], sprint: 2, test: "PASS", state: "APPROVED" },
  { path: "GET /api/assets/{id}", service: "Asset service", text: "One asset with its place in the hierarchy and its current health.", res: asset, screens: ["Asset detail", "Asset 3D viewer"], sprint: 2, test: "PASS", state: "APPROVED" },
  { path: "GET /api/alerts", service: "Alert service", text: "Open alerts, worst first. Can be filtered by severity and asset.", res: list(alert), screens: ["Alerts", "Dashboard"], sprint: 3, test: "PASS", state: "APPROVED" },
  { path: "PATCH /api/alerts/{id}/severity", service: "Alert service", text: "Changes the severity of an alert and records who did it.", req: obj({ severity: { enum: ["info", "warning", "critical"] }, reason: str }, ["severity"]), res: alert, screens: ["Alerts"], sprint: 4, test: "NOT_RUN", state: "IN_REVIEW" },
  { path: "GET /api/telemetry", service: "Telemetry service", text: "Readings for one signal over a period. Times out above 10,000 points, see TWX-BUG-004.", res: obj({ signal: str, unit: str, points: { type: "array", items: obj({ t: { type: "string", format: "date-time" }, v: num }) } }), screens: ["Asset detail", "Dashboard", "Telemetry explorer"], sprint: 4, test: "FAIL", state: "APPROVED" },
  { path: "POST /api/work-orders", service: "Work order service", text: "Creates a work order, optionally from an alert.", req: obj({ assetId: str, alertId: str, title: str, priority: { enum: ["low", "medium", "high"] }, dueOn: { type: "string", format: "date" } }, ["assetId", "title"]), res: obj({ id: str, code: str, status: str }), screens: ["Work orders", "Asset detail"], sprint: 4, test: "NOT_RUN", state: "DRAFT" },
  { path: "GET /api/reports/compliance", service: "Asset service", text: "Compliance report for a site and period, as JSON or PDF.", screens: ["Reports"], sprint: 5, test: "NOT_RUN", state: "DRAFT" },
];

const SERVICES: [name: string, kind: string, status: string, owner: "be" | "arch", description: string, tables: string[]][] = [
  ["Asset service", "SERVICE", "ACTIVE", "be", "Assets, their hierarchy and documents.", []],
  ["Alert service", "SERVICE", "ACTIVE", "be", "Checks readings against alert rules and tells people.", []],
  ["Telemetry service", "SERVICE", "DEGRADED", "be", "Takes in readings from the plants and serves them to charts. Slow on long periods.", []],
  ["Work order service", "SERVICE", "PLANNED", "be", "Work orders and their hand-off to SAP.", []],
  ["Core database", "DATABASE", "ACTIVE", "be", "PostgreSQL. The system of record for everything except readings.", ["assets", "asset_documents", "alerts", "alert_rules", "work_orders", "users", "audit_log"]],
  ["Telemetry database", "DATABASE", "ACTIVE", "arch", "TimescaleDB. Raw readings for 90 days, hourly averages for five years.", ["readings", "readings_hourly", "signals"]],
  ["Event stream", "QUEUE", "ACTIVE", "arch", "Kafka topics between plant gateways and services.", ["telemetry.raw", "alerts.raised"]],
  ["Document storage", "STORAGE", "ACTIVE", "be", "S3 bucket for manuals, photos and 3D models.", []],
];

type AdrDef = { title: string; context: string; decision: string; consequences: string; status: ApprovalState; at: number; replaces?: number; note?: string };
const ADRS: AdrDef[] = [
  { title: "Keep telemetry in PostgreSQL", status: "APPROVED", at: 62, context: "The pilot sends about 200 readings a second. The team already runs PostgreSQL.", decision: "Store readings in a partitioned table in the core database.", consequences: "Nothing new to run. We expect to revisit this above 2,000 readings a second." },
  { title: "One API gateway in front of every service", status: "APPROVED", at: 55, context: "The web and mobile apps would otherwise need to know each service’s address and sign in to each one.", decision: "All client traffic goes through one gateway that checks the sign-in token, limits request rates and routes to services.", consequences: "Clients have one address and one sign-in.\nThe gateway has to be highly available, so it runs in three zones." },
  { title: "Move telemetry to TimescaleDB", status: "APPROVED", at: 20, replaces: 0, context: "Three plants now send 4,000 readings a second. Charts over 30 days take 11 seconds, and nightly clean-up locks the table.", decision: "Move readings to a separate TimescaleDB with compression and hourly averages. Assets and alerts stay in the core database.", consequences: "30-day charts come back in under a second.\nOne more database to back up and upgrade.\nReports that join readings to assets go through the telemetry service." },
  { title: "Show live 3D values over WebSocket", status: "IN_REVIEW", at: 2, context: "The 3D viewer shows up to 60 sensors that change every second. Polling each one would send 60 requests a second for every viewer.", decision: "Open one WebSocket per viewer. The telemetry service pushes only the values that changed, at most once a second.", consequences: "Far fewer requests, and values feel live.\nThe gateway must support long connections, and the viewer needs a polling fallback for plants that block WebSocket." },
  { title: "Work offline on field tablets", status: "CHANGES_REQUESTED", at: 6, note: "Please add how we resolve two people editing the same work order.", context: "Technicians lose the network in about a third of the plant.", decision: "Keep today’s work orders on the tablet and send changes when it reconnects.", consequences: "Technicians can keep working. Data can be up to a day old." },
  { title: "Split reports into their own service", status: "DRAFT", at: 1, context: "Compliance reports read a year of data and slow down the asset service while they run.", decision: "", consequences: "" },
];

const DIAGRAMS: [title: string, description: string, source: string][] = [
  ["System context", "Who uses TwinX and which systems it talks to.", `flowchart LR
  op([Plant operator]) --> twx
  tech([Field technician]) --> twx
  twx[TwinX Platform] --> sap[SAP Plant Maintenance]
  twx --> idp[Microsoft Entra ID]
  gw[Plant gateways] -->|OPC UA over MQTT| twx`],
  ["Services and data", "How a request reaches the data, and which service owns which database.", `flowchart TB
  web[Web app] --> gate[API gateway]
  mob[Mobile app] --> gate
  gate --> assets[Asset service]
  gate --> alerts[Alert service]
  gate --> tele[Telemetry service]
  gate --> wo[Work order service]
  assets --> core[(Core database)]
  alerts --> core
  wo --> core
  tele --> ts[(Telemetry database)]
  bus{{Event stream}} --> tele
  bus --> alerts`],
  ["From reading to alert", "What happens between a sensor reading and the operator seeing an alert.", `sequenceDiagram
  participant G as Plant gateway
  participant T as Telemetry service
  participant A as Alert service
  participant W as Web app
  G->>T: Reading (bearing 84 °C)
  T->>T: Store
  T->>A: telemetry.raw
  A->>A: Over the 80 °C limit?
  A-->>W: Alert raised
  W->>A: Acknowledge`],
];

const T = (category: string, status: string, owner: "be" | "fe" | "arch", name: string, details: Record<string, string>) => ({ category, status, owner, name, details });
const REGISTERS = [
  T("STACK", "ADOPTED", "fe", "Next.js", { layer: "Frontend", version: "15", purpose: "The web app: pages, routing and server rendering.", link: "https://nextjs.org/docs" }),
  T("STACK", "ADOPTED", "fe", "TypeScript", { layer: "Frontend", version: "5", purpose: "Every service and app, so contracts are shared as types.", link: "https://www.typescriptlang.org/docs/" }),
  T("STACK", "TRIAL", "fe", "Three.js", { layer: "Frontend", purpose: "The 3D asset viewer. Decide after the CAD export arrives.", link: "https://threejs.org/docs/" }),
  T("STACK", "ADOPTED", "be", "Node.js", { layer: "Backend", version: "22", purpose: "Runs the services.", link: "https://nodejs.org/docs/latest-v22.x/api/" }),
  T("STACK", "ADOPTED", "be", "PostgreSQL", { layer: "Data", version: "16", purpose: "System of record for assets, alerts and work orders.", link: "https://www.postgresql.org/docs/16/" }),
  T("STACK", "ADOPTED", "arch", "TimescaleDB", { layer: "Data", purpose: "Sensor readings. See the decision to move telemetry.", link: "https://docs.timescale.com/" }),
  T("STACK", "ADOPTED", "arch", "Apache Kafka", { layer: "Infrastructure", purpose: "Event stream between plants and services.", link: "https://kafka.apache.org/documentation/" }),
  T("STACK", "RETIRING", "be", "RabbitMQ", { layer: "Infrastructure", purpose: "Used in the pilot. Two consumers still to move to Kafka." }),
  T("ENVIRONMENT", "ACTIVE", "be", "Development", { stage: "Dev", url: "https://dev.twinx.example", hosting: "Kubernetes, one node", notes: "Deployed on every merge. Made-up data." }),
  T("ENVIRONMENT", "ACTIVE", "be", "QA", { stage: "QA", url: "https://qa.twinx.example", hosting: "Kubernetes, one node", notes: "Reset every night from a fixed data set." }),
  T("ENVIRONMENT", "ACTIVE", "arch", "UAT", { stage: "UAT", url: "https://uat.twinx.example", hosting: "Kubernetes, two zones", notes: "Plant 2 operators test here. Anonymised data." }),
  T("ENVIRONMENT", "ACTIVE", "arch", "Production", { stage: "Prod", url: "https://app.twinx.example", hosting: "Kubernetes, three zones", notes: "Released by the project manager after both sign-offs." }),
  T("INTEGRATION", "ACTIVE", "arch", "Plant gateways", { direction: "Inbound", protocol: "OPC UA over MQTT", auth: "Client certificate per plant", purpose: "Sensor readings, once a second." }),
  T("INTEGRATION", "PLANNED", "be", "SAP Plant Maintenance", { direction: "Both ways", protocol: "OData", auth: "OAuth client", purpose: "Sends work orders to SAP and reads back their status." }),
  T("INTEGRATION", "ACTIVE", "arch", "Microsoft Entra ID", { direction: "Inbound", protocol: "OpenID Connect", auth: "OAuth client", purpose: "Single sign-on for staff." }),
  T("INTEGRATION", "DEGRADED", "be", "CAD model export", { direction: "Inbound", protocol: "SFTP, glTF files", auth: "SSH key", purpose: "3D models for the asset viewer. The vendor’s export is late." }),
  T("NFR", "MET", "fe", "Dashboard loads quickly", { area: "Performance", target: "p95 under 2 s on 4G", current: "p95 1.6 s", measure: "Lighthouse on every release, real-user timing weekly." }),
  T("NFR", "MISSED", "be", "Telemetry queries stay fast", { area: "Performance", target: "30 days in under 1 s", current: "Times out above 10,000 points", measure: "k6 load test before each release." }),
  T("NFR", "MET", "arch", "Data is encrypted", { area: "Security", target: "TLS 1.3 in transit, AES-256 at rest", current: "In place everywhere", measure: "Yearly penetration test and monthly configuration scan." }),
  T("NFR", "AT_RISK", "arch", "Room to grow", { area: "Scalability", target: "20 plants, 25,000 readings a second", current: "Tested to 12,000", measure: "Load test each quarter." }),
  T("NFR", "MET", "arch", "Available around the clock", { area: "Reliability", target: "99.9% a month", current: "99.94% last month", measure: "Uptime checks every minute from two regions." }),
  T("NFR", "UNMEASURED", "fe", "Usable by everyone", { area: "Accessibility", target: "WCAG 2.2 AA", measure: "Automated checks in CI, plus a manual audit before v1.0." }),
];

/** Stand-ins for screenshots of the running app. The dashboard shows the overlapping tiles from TWX-BUG-001, so there's a difference to spot. */
async function buildShot(name: string) {
  const file = `${name.toLowerCase().replace(/ /g, "-")}.webp`;
  let img: Buffer;
  try { img = readFileSync(join(process.cwd(), "prisma/seed/screens", file)); } catch { return null; }
  if (name === "Dashboard") {
    const tile = await sharp(img).extract({ left: 494, top: 91, width: 244, height: 108 }).toBuffer();
    const gap = await sharp(img).extract({ left: 212, top: 91, width: 20, height: 108 }).resize(60, 108, { fit: "fill" }).toBuffer();
    img = await sharp(img).composite([{ input: gap, left: 690, top: 91 }, { input: tile, left: 446, top: 91 }]).webp({ quality: 90 }).toBuffer();
  }
  return { storageKey: `db:${randomUUID()}`, data: new Uint8Array(img), fileName: `build-${file}`, mimeType: "image/webp", sizeBytes: img.length, width: 1280, height: 800 };
}

export async function seedBuildModules(prisma: PrismaClient) {
  const twx = await prisma.project.findFirst({ where: { key: "TWX" }, orderBy: { createdAt: "asc" } });
  const people = new Map((await prisma.user.findMany({ where: { email: { in: ["fe", "be", "architect"].map((k) => `${k}@twinx.dev`) } }, select: { id: true, email: true } })).map((u) => [u.email.split("@")[0], u.id]));
  const fe = people.get("fe"), be = people.get("be"), arch = people.get("architect");
  if (!twx || !fe || !be || !arch) return;
  const P = twx.id, who = { fe, be, arch };
  const existing = await Promise.all([prisma.service.count({ where: { projectId: P } }), prisma.adr.count({ where: { projectId: P } }), prisma.diagram.count({ where: { projectId: P } }), prisma.techItem.count({ where: { projectId: P } })]);
  if (existing.some(Boolean)) return;
  console.log("Adding Frontend, Backend and Architecture demo data to TWX…");

  const [screens, sprints, apis] = await Promise.all([
    prisma.screen.findMany({ where: { projectId: P }, include: { _count: { select: { buildShots: true } } } }),
    prisma.sprint.findMany({ where: { projectId: P }, orderBy: { startDate: "asc" } }),
    prisma.api.findMany({ where: { projectId: P } }),
  ]);
  const byName = new Map(screens.map((s) => [s.name, s])), sprintId = (n: number) => sprints.find((s) => s.name === `Sprint ${n}`)?.id ?? null;
  const shots = await Promise.all(["Login", "Dashboard", "Asset list", "Asset detail"].map(async (n) => [byName.get(n), await buildShot(n)] as const));

  // All or nothing, so a failed deploy can't leave half a demo that then never gets completed.
  await prisma.$transaction(async (tx) => {
    for (const [name, branch, checks] of BUILDS) {
      const s = byName.get(name);
      if (!s) continue;
      await tx.screen.update({ where: { id: s.id }, data: {
        ...(!s.checklist && s.buildStatus !== "NOT_STARTED" && { checklist: Object.fromEntries(CHECKS.map((k) => [k, s.buildStatus === "DONE" || checks.includes(k)])) }), ...(!s.branch && { branch }),
        // An early demo pointed at an API that doesn't exist.
        ...(s.blockers === "Waiting on alert severity API (TWX-API-012)" && { blockers: "Waiting on alert severity API (TWX-API-004)" }),
      } });
    }
    for (const [s, image] of shots) if (s && image && !s._count.buildShots) await tx.buildShot.create({ data: { ...image, projectId: P, screenId: s.id, createdById: s.developerId ?? fe, createdAt: ago(2) } });

    const services = new Map<string, string>();
    for (const [name, kind, status, owner, description, tables] of SERVICES) services.set(name, (await tx.service.create({ data: { projectId: P, name, kind, status, ownerId: who[owner], description, tables } })).id);

    for (const d of APIS) {
      const a = apis.find((x) => `${x.method} ${x.path}` === d.path);
      if (!a || a.description || a.requestSchema || a.responseSchema) continue;
      await tx.api.update({ where: { id: a.id }, data: {
        description: d.text, requestSchema: d.req, responseSchema: d.res, contractStatus: d.state, ...(!a.serviceId && { serviceId: services.get(d.service) }), ...(!a.sprintId && { sprintId: sprintId(d.sprint) }), ...(a.testStatus === "NOT_RUN" && { testStatus: d.test }),
      } });
      await tx.entityLink.createMany({ skipDuplicates: true, data: d.screens.flatMap((n) => { const s = byName.get(n); return s ? [{ projectId: P, fromType: "API" as const, fromId: a.id, toType: "SCREEN" as const, toId: s.id }] : []; }) });
      if (d.state === "APPROVED") await tx.approval.create({ data: { projectId: P, entityType: "API", entityId: a.id, fromState: "IN_REVIEW", toState: "APPROVED", actorId: arch, createdAt: ago(15) } });
    }

    const adrIds: string[] = [];
    for (const [i, a] of ADRS.entries()) {
      const row = await tx.adr.create({ data: {
        projectId: P, code: `TWX-ADR-${String(i + 1).padStart(3, "0")}`, title: a.title, context: a.context, decision: a.decision, consequences: a.consequences, status: a.status, authorId: i === 5 ? be : arch,
        supersedesId: a.replaces === undefined ? null : adrIds[a.replaces], decidedAt: a.status === "APPROVED" ? ago(a.at) : null, createdAt: ago(a.at + 3), updatedAt: ago(a.at),
      } });
      adrIds.push(row.id);
      if (a.status === "APPROVED" || a.note) await tx.approval.create({ data: { projectId: P, entityType: "ADR", entityId: row.id, fromState: "IN_REVIEW", toState: a.status, actorId: arch, comment: a.note ?? null, createdAt: ago(a.at) } });
    }
    await tx.idCounter.upsert({ where: { projectId_prefix: { projectId: P, prefix: "ADR" } }, create: { projectId: P, prefix: "ADR", value: ADRS.length }, update: { value: ADRS.length } });
    // The first demo APIs were added without a counter. Start it after the highest code in use.
    const top = Math.max(0, ...apis.map((a) => Number(/-API-(\d+)$/.exec(a.code)?.[1] ?? 0)));
    const counter = await tx.idCounter.findUnique({ where: { projectId_prefix: { projectId: P, prefix: "API" } } });
    if ((counter?.value ?? 0) < top) await tx.idCounter.upsert({ where: { projectId_prefix: { projectId: P, prefix: "API" } }, create: { projectId: P, prefix: "API", value: top }, update: { value: top } });

    for (const [i, [title, description, source]] of DIAGRAMS.entries()) await tx.diagram.create({ data: { projectId: P, title, description, source, kind: "MERMAID", createdById: arch, createdAt: ago(30 - i), updatedAt: ago(10 - i) } });
    await tx.techItem.createMany({ data: REGISTERS.map(({ owner, ...t }, i) => ({ ...t, projectId: P, ownerId: who[owner], createdAt: new Date(ago(40).getTime() + i * 1000) })) });
  }, { timeout: 120_000, maxWait: 20_000 });
  console.log(`Added ${SERVICES.length} services, ${ADRS.length} decisions, ${DIAGRAMS.length} diagrams and ${REGISTERS.length} register entries.`);
}
