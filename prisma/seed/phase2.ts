// Phase 2 demo data for the Requirements space: descriptions and acceptance criteria,
// epics → features → stories, traceability links, a document library and a PRD.
// Additive and idempotent: runs only when the TWX project exists and has no epics yet,
// so it can top up a live database that was seeded before Phase 2 without touching anything else.
import { createHash, randomUUID } from "node:crypto";
import type { PrismaClient, EntityType } from "@prisma/client";

const day = 24 * 3600 * 1000;
const ago = (d: number) => new Date(Date.now() - d * day);

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const rich = (...paras: string[]) => ({ type: "doc", content: paras.map(p) });

/** A small, valid one-page PDF with real text, so preview and text extraction can be shown. */
function simplePdf(title: string, lines: string[]) {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const body = [`BT /F1 20 Tf 60 780 Td (${esc(title)}) Tj ET`, ...lines.map((l, i) => `BT /F1 11 Tf 60 ${745 - i * 18} Td (${esc(l)}) Tj ET`)].join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

export async function seedRequirementsSpace(prisma: PrismaClient) {
  const twx = await prisma.project.findFirst({ where: { key: "TWX" }, orderBy: { createdAt: "asc" } });
  if (!twx) return;
  if ((await prisma.epic.count({ where: { projectId: twx.id } })) > 0) return;
  const byEmail = async (e: string) => (await prisma.user.findUnique({ where: { email: e } }))?.id;
  const ba = await byEmail("ba@twinx.dev");
  const po = await byEmail("po@twinx.dev");
  const ux = await byEmail("ux@twinx.dev");
  const fe = await byEmail("fe@twinx.dev");
  if (!ba || !po) return;
  console.log("Adding Requirements space demo data to TWX…");
  const P = twx.id;

  // ── Requirement detail ──
  const detail: Record<string, [string, string[]]> = {
    "TWX-REQ-001": ["Users sign in with company SSO (Google or Microsoft) or with email and password. Invite-only: nobody can sign up on their own.", ["Given an invited user, when they sign in with SSO, then they land on their dashboard", "Given an uninvited email, when it tries to sign in, then access is refused with a clear message"]],
    "TWX-REQ-002": ["Each person's access is decided by their role in each project: None, View, Edit or Approve per module.", ["A UX designer can't open the Backend module", "A Product Owner can approve requirements", "Admins can override access per project"]],
    "TWX-REQ-003": ["Operators browse assets as Site → Area → Line → Asset, and can search by tag.", ["The hierarchy loads in under 1 second for 5,000 assets", "Search by asset tag returns exact matches first"]],
    "TWX-REQ-004": ["Raise an alert within 5 seconds when a sensor value crosses its configured threshold, and show it in the alert inbox.", ["Given a threshold of 80°C, when a reading of 81°C arrives, then an alert appears within 5 seconds", "Alerts show asset, value, threshold and time", "Duplicate alerts for the same breach are merged"]],
    "TWX-REQ-005": ["Show a 3D model of an asset with live sensor values pinned to their location.", ["The model rotates and zooms with mouse and touch", "Sensor pins update at least every 5 seconds"]],
    "TWX-REQ-006": ["Compliance officers export monthly reports as PDF and Excel.", ["Reports include every alert and who acknowledged it"]],
    "TWX-REQ-007": ["An operator can create a work order straight from an alert, pre-filled with the asset and the alert details.", ["The work order links back to the alert", "The alert shows the work order number once created"]],
    "TWX-REQ-008": ["Every create, update and delete is recorded with who, when, and what changed.", ["The audit log can be filtered by person, module and date", "Entries can't be edited or deleted"]],
  };
  const reqs = await prisma.requirement.findMany({ where: { projectId: P } });
  const R = new Map(reqs.map((r) => [r.code, r]));
  for (const r of reqs) {
    const d = detail[r.code];
    if (!d || r.descriptionText) continue;
    await prisma.requirement.update({ where: { id: r.id }, data: { description: rich(d[0]), descriptionText: d[0], acceptanceCriteria: d[1], type: r.code === "TWX-REQ-008" ? "NON_FUNCTIONAL" : "FUNCTIONAL", lockedAt: r.status === "APPROVED" ? ago(10) : null } });
    if (r.status === "APPROVED" && !(await prisma.requirementRevision.count({ where: { requirementId: r.id } }))) {
      await prisma.requirementRevision.create({ data: { projectId: P, requirementId: r.id, version: r.version, approvedById: po, approvedAt: ago(10), snapshot: { code: r.code, title: r.title, descriptionText: d[0], acceptanceCriteria: d[1], type: "FUNCTIONAL", priority: r.priority } } });
      await prisma.approval.createMany({ data: [
        { projectId: P, entityType: "REQUIREMENT", entityId: r.id, fromState: "DRAFT", toState: "IN_REVIEW", actorId: ba, createdAt: ago(12) },
        { projectId: P, entityType: "REQUIREMENT", entityId: r.id, fromState: "IN_REVIEW", toState: "APPROVED", actorId: po, createdAt: ago(10) },
      ] });
    }
  }
  const off = R.get("TWX-REQ-009");
  if (off && off.status === "CHANGES_REQUESTED" && !(await prisma.approval.count({ where: { entityId: off.id } }))) {
    await prisma.approval.create({ data: { projectId: P, entityType: "REQUIREMENT", entityId: off.id, fromState: "IN_REVIEW", toState: "CHANGES_REQUESTED", actorId: po, comment: "Which data must work offline? Please list the screens and how long tablets can stay offline.", createdAt: ago(2) } });
  }

  // ── Epics → features → stories ──
  type S = [asA: string, iWant: string, soThat: string, points: number, status: "DRAFT" | "IN_REVIEW" | "APPROVED", ac: string[]];
  const backlog: { title: string; desc: string; status: "DRAFT" | "IN_REVIEW" | "APPROVED"; reqs: string[]; features: { title: string; status: "DRAFT" | "IN_REVIEW" | "APPROVED"; stories: S[] }[] }[] = [
    { title: "Alerting and incident response", desc: "Detect threshold breaches and get the right person on them fast.", status: "APPROVED", reqs: ["TWX-REQ-004", "TWX-REQ-007"], features: [
      { title: "Alert inbox", status: "APPROVED", stories: [
        ["plant operator", "to see new alerts at the top of a live list", "I notice breaches as they happen", 3, "APPROVED", ["New alerts appear without refreshing", "Critical alerts are highlighted"]],
        ["plant operator", "to acknowledge an alert from the list", "the team knows someone is on it", 2, "APPROVED", ["Acknowledging records my name and the time"]],
        ["shift lead", "unacknowledged critical alerts to escalate to me after 10 minutes", "nothing critical is missed", 5, "IN_REVIEW", ["Escalation is sent once, not repeatedly"]],
      ] },
      { title: "Work orders from alerts", status: "IN_REVIEW", stories: [
        ["plant operator", "to create a work order from an alert", "maintenance can start without retyping details", 3, "DRAFT", ["The asset and alert are pre-filled"]],
      ] },
    ] },
    { title: "Asset visibility", desc: "Find any asset quickly and see its live condition.", status: "APPROVED", reqs: ["TWX-REQ-003", "TWX-REQ-005"], features: [
      { title: "Asset hierarchy", status: "APPROVED", stories: [
        ["reliability engineer", "to browse assets by site, area and line", "I can find equipment the way the plant is laid out", 3, "APPROVED", ["The tree remembers what I expanded"]],
        ["reliability engineer", "to search assets by tag", "I can jump straight to one I know", 2, "APPROVED", []],
      ] },
      { title: "3D twin viewer", status: "DRAFT", stories: [
        ["maintenance planner", "to see live sensor values on the 3D model", "I can spot where the problem is", 8, "DRAFT", ["Pins update every 5 seconds"]],
      ] },
    ] },
    { title: "Governance and compliance", desc: "Access control, audit trail and reporting for regulated sites.", status: "DRAFT", reqs: ["TWX-REQ-002", "TWX-REQ-006", "TWX-REQ-008"], features: [
      { title: "Compliance reports", status: "DRAFT", stories: [
        ["compliance officer", "to export a monthly alert report as PDF", "I can file it with the regulator", 5, "DRAFT", []],
      ] },
    ] },
  ];
  let e = 0, f = 0, s = 0;
  const link = (fromType: EntityType, fromId: string, toType: EntityType, toId: string) => prisma.entityLink.create({ data: { projectId: P, fromType, fromId, toType, toId } });
  const storyIds: Record<string, string> = {};
  for (const ep of backlog) {
    const epic = await prisma.epic.create({ data: { projectId: P, code: `TWX-EPIC-${String(++e).padStart(3, "0")}`, title: ep.title, description: ep.desc, status: ep.status, ownerId: ba } });
    for (const rc of ep.reqs) { const r = R.get(rc); if (r) await link("REQUIREMENT", r.id, "EPIC", epic.id); }
    for (const ft of ep.features) {
      const feat = await prisma.feature.create({ data: { projectId: P, epicId: epic.id, code: `TWX-FEAT-${String(++f).padStart(3, "0")}`, title: ft.title, status: ft.status } });
      for (const [asA, iWant, soThat, points, status, ac] of ft.stories) {
        const st = await prisma.userStory.create({ data: { projectId: P, featureId: feat.id, code: `TWX-STORY-${String(++s).padStart(3, "0")}`, asA, iWant, soThat, points, status, acceptanceCriteria: ac } });
        storyIds[iWant] = st.id;
      }
    }
  }
  for (const [prefix, value] of [["EPIC", e], ["FEAT", f], ["STORY", s]] as const) {
    await prisma.idCounter.upsert({ where: { projectId_prefix: { projectId: P, prefix } }, create: { projectId: P, prefix, value }, update: { value } });
  }
  const r4 = R.get("TWX-REQ-004");
  if (r4) {
    for (const k of ["to see new alerts at the top of a live list", "to acknowledge an alert from the list"]) await link("REQUIREMENT", r4.id, "USER_STORY", storyIds[k]);
  }

  // ── Traceability to screens, tasks, tests and releases ──
  const find = async <T extends { id: string }>(q: Promise<T | null>) => (await q)?.id;
  const trace: [string, EntityType, Promise<string | undefined>][] = [
    ["TWX-REQ-001", "SCREEN", find(prisma.screen.findFirst({ where: { projectId: P, name: "Login" } }))],
    ["TWX-REQ-002", "SCREEN", find(prisma.screen.findFirst({ where: { projectId: P, name: "User management" } }))],
    ["TWX-REQ-003", "SCREEN", find(prisma.screen.findFirst({ where: { projectId: P, name: "Asset list" } }))],
    ["TWX-REQ-003", "SCREEN", find(prisma.screen.findFirst({ where: { projectId: P, name: "Asset detail" } }))],
    ["TWX-REQ-004", "SCREEN", find(prisma.screen.findFirst({ where: { projectId: P, name: "Alerts" } }))],
    ["TWX-REQ-004", "SCREEN", find(prisma.screen.findFirst({ where: { projectId: P, name: "Alert rule editor" } }))],
    ["TWX-REQ-004", "TASK", find(prisma.task.findFirst({ where: { projectId: P, title: "Wire alert API to list" } }))],
    ["TWX-REQ-004", "TASK", find(prisma.task.findFirst({ where: { projectId: P, title: "Alert severity endpoint" } }))],
    ["TWX-REQ-004", "TEST_CASE", find(prisma.testCase.findFirst({ where: { projectId: P } }))],
    ["TWX-REQ-004", "RELEASE", find(prisma.release.findFirst({ where: { projectId: P, version: "v1.0.0" } }))],
    ["TWX-REQ-005", "SCREEN", find(prisma.screen.findFirst({ where: { projectId: P, name: "Asset 3D viewer" } }))],
    ["TWX-REQ-005", "TASK", find(prisma.task.findFirst({ where: { projectId: P, title: "3D viewer camera controls" } }))],
    ["TWX-REQ-006", "SCREEN", find(prisma.screen.findFirst({ where: { projectId: P, name: "Reports" } }))],
    ["TWX-REQ-007", "SCREEN", find(prisma.screen.findFirst({ where: { projectId: P, name: "Work orders" } }))],
    ["TWX-REQ-007", "TASK", find(prisma.task.findFirst({ where: { projectId: P, title: "Work order form validation" } }))],
    ["TWX-REQ-001", "RELEASE", find(prisma.release.findFirst({ where: { projectId: P, version: "v0.9.0" } }))],
  ];
  for (const [code, type, idP] of trace) {
    const id = await idP; const r = R.get(code);
    if (id && r && !(await prisma.entityLink.count({ where: { projectId: P, fromType: "REQUIREMENT", fromId: r.id, toType: type, toId: id } }))) await link("REQUIREMENT", r.id, type, id);
  }

  // ── Document library ──
  const folder = await prisma.folder.create({ data: { projectId: P, name: "Client inputs" } });
  const notesFolder = await prisma.folder.create({ data: { projectId: P, name: "Meeting notes" } });
  const addDoc = async (o: { title: string; kind: string; tags: string[]; folderId: string | null; fileName: string; mime: string; bytes: Buffer; text: string; by: string; when: number; description?: string }) => {
    const doc = await prisma.document.create({ data: { projectId: P, folderId: o.folderId, title: o.title, description: o.description ?? null, kind: o.kind, tags: o.tags, uploadedById: o.by, createdAt: ago(o.when) } });
    const v = await prisma.documentVersion.create({ data: {
      projectId: P, documentId: doc.id, version: 1, storageKey: `db:${randomUUID()}`, data: new Uint8Array(o.bytes), fileName: o.fileName, mimeType: o.mime, sizeBytes: o.bytes.length,
      checksum: createHash("sha256").update(o.bytes).digest("hex"), extractedText: o.text, scanStatus: "CLEAN", uploadedById: o.by, createdAt: ago(o.when),
    } });
    await prisma.document.update({ where: { id: doc.id }, data: { currentVerId: v.id } });
    return doc;
  };
  const prdLines = [
    "Client: Northwind Manufacturing. Version 1.2.",
    "Problem: operators miss threshold breaches because alerts only arrive by email.",
    "1. Raise an alert within 5 seconds of a sensor crossing its threshold.",
    "2. Operators acknowledge alerts from a live list; we record who and when.",
    "3. Critical alerts nobody acknowledges escalate to the shift lead after 10 minutes.",
    "4. Operators create a work order straight from an alert.",
    "Out of scope for v1: SMS delivery, mobile push.",
  ];
  const prdDoc = await addDoc({ title: "Northwind alerting PRD", kind: "PRD", tags: ["alerts", "client"], folderId: folder.id, fileName: "Northwind alerting PRD.pdf", mime: "application/pdf", bytes: simplePdf("Northwind alerting PRD", prdLines), text: ["Northwind alerting PRD", ...prdLines].join("\n"), by: ba, when: 20, description: "Shared by the client at kickoff." });
  const brdLines = ["Objective: cut unplanned downtime by 15% in 12 months.", "Stakeholders: plant managers, maintenance, compliance.", "Rule: every alert must be traceable to who acknowledged it."];
  await addDoc({ title: "Business requirements v0.3", kind: "BRD", tags: ["client"], folderId: folder.id, fileName: "BRD v0.3.pdf", mime: "application/pdf", bytes: simplePdf("Business requirements v0.3", brdLines), text: brdLines.join("\n"), by: po ?? ba, when: 25 });
  const notes = "Kickoff workshop, 3 Dec\n\nAttendees: Priya (BA), PO, Northwind ops leads\n\n- Alerts by email are ignored at night\n- Need escalation to shift lead\n- Offline mode for tablets: to be confirmed\n- Next: share PRD draft by Friday";
  await addDoc({ title: "Kickoff workshop notes", kind: "MEETING_NOTES", tags: ["workshop"], folderId: notesFolder.id, fileName: "kickoff-notes.md", mime: "text/markdown", bytes: Buffer.from(notes), text: notes, by: ba, when: 19 });
  for (const code of ["TWX-REQ-004", "TWX-REQ-007"]) { const r = R.get(code); if (r) await prisma.requirement.update({ where: { id: r.id }, data: { sourceDocumentId: prdDoc.id } }); }
  await prisma.comment.create({ data: { projectId: P, entityType: "DOCUMENT", entityId: prdDoc.id, authorId: po ?? ba, body: "Section 3 (escalation) is new since v1.1. @priya can you add it to the register?", mentions: [], createdAt: ago(18) } });
  if (r4) await prisma.comment.create({ data: { projectId: P, entityType: "REQUIREMENT", entityId: r4.id, authorId: ux ?? ba, body: "Designs for the alert inbox are in review. Should duplicates show a count badge?", mentions: [], createdAt: ago(1) } });

  // ── A PRD written in the app ──
  const prdContent = { type: "doc", content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Problem" }] },
    p("Operators at Northwind miss threshold breaches because alerts only arrive by email, and nobody owns them overnight."),
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Goals" }] },
    { type: "bulletList", content: ["Every critical alert acknowledged within 10 minutes", "Fewer than 1 in 20 alerts are duplicates"].map((t) => ({ type: "listItem", content: [p(t)] })) },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Requirements" }] },
    p("See TWX-REQ-004 and TWX-REQ-007 in the register."),
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Success metrics" }] },
    p("Median time to acknowledge under 3 minutes after one month."),
  ] };
  await prisma.prdDoc.create({ data: { projectId: P, title: "Alerting v1 PRD", template: "PRD", content: prdContent, contentText: "Problem Operators at Northwind miss threshold breaches… Goals… Requirements… Success metrics…", status: "APPROVED", authorId: ba, updatedById: ba, createdAt: ago(16) } });
  await prisma.prdDoc.create({ data: { projectId: P, title: "Offline tablets feature brief", template: "FEATURE_BRIEF", content: rich("Why: field technicians lose signal in the basement plant rooms.", "What: cache asset details and queue readings until back online."), contentText: "Why: field technicians lose signal in the basement plant rooms. What: cache asset details and queue readings until back online.", status: "DRAFT", authorId: ba, updatedById: fe ?? ba, createdAt: ago(3) } });
  console.log(`Added ${e} epics, ${f} features, ${s} stories, 3 documents and 2 PRDs to TWX.`);
}
