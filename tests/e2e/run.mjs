// End-to-end checks (Phases 1–2) against a running server (default http://localhost:3000).
// Usage: npm run e2e   (SCREENSHOTS=dir to save screenshots)
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PASSWORD = "TwinX!demo2026";
const SHOTS = process.env.SCREENSHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let passed = 0, failed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message.split("\n")[0]}`); }
}
function assert(c, msg) { if (!c) throw new Error(msg); }

async function login(browser, email, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: opts.scale ?? 1, colorScheme: opts.dark ? "dark" : "light" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await Promise.all([page.waitForURL(/\/dashboard/), page.click('button[type="submit"]')]);
  return { ctx, page };
}
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });

const browser = await chromium.launch();

console.log("Auth");
await check("unauthenticated visit redirects to login", async () => {
  const p = await browser.newPage();
  await p.goto(`${BASE}/p/TWX/overview`);
  assert(p.url().includes("/login"), `ended on ${p.url()}`);
  await shot(p, "01-login");
  await p.close();
});
await check("wrong password shows an error", async () => {
  const p = await browser.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("#email", "admin@twinx.dev");
  await p.fill("#password", "nope");
  await p.click('button[type="submit"]');
  await p.getByRole("alert").waitFor({ timeout: 5000 });
  await p.close();
});

console.log("Admin");
const admin = await login(browser, "admin@twinx.dev", { scale: 2 });
await check("projects dashboard shows all 3 projects as cards", async () => {
  const { page } = admin;
  await page.goto(`${BASE}/projects`);
  await page.getByRole("heading", { name: "Your projects" }).waitFor();
  for (const n of ["TwinX Platform", "Asset Monitoring", "Field Service App"]) await page.getByRole("heading", { name: n }).waitFor();
  await page.waitForTimeout(400);
  await shot(page, "02-projects-cards");
});
await check("table toggle shows progress and sprint columns", async () => {
  const { page } = admin;
  await page.getByRole("radio", { name: "Table" }).click();
  await page.getByRole("columnheader", { name: /Current sprint/ }).waitFor();
  await page.getByRole("cell", { name: "Sprint 4" }).waitFor();
  await shot(page, "03-projects-table");
  await page.getByRole("radio", { name: "Cards" }).click();
});
await check("Cmd+K palette navigates to a project", async () => {
  const { page } = admin;
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder(/Search projects/).fill("twinx plat");
  await page.waitForTimeout(200);
  await shot(page, "04-command-palette");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/p\/TWX\/overview/);
});
await check("overview shows KPIs and activity", async () => {
  const { page } = admin;
  await page.getByText("Requirements approved").waitFor();
  await page.getByText("Open bugs").waitFor();
  await page.getByText("approved TWX-REQ-005").waitFor();
  await page.waitForTimeout(300);
  await shot(page, "05-overview");
});
await check("admin sees all 11 sidebar items including Settings", async () => {
  const { page } = admin;
  const items = await page.getByRole("navigation", { name: "Project" }).getByRole("link").count();
  assert(items === 11, `saw ${items}`);
});
await check("notifications show unread count", async () => {
  const { page } = admin;
  await page.getByRole("button", { name: /Notifications, 2 unread/ }).click();
  await page.getByText("TWX-REQ-004 is waiting for review").waitFor();
  await shot(page, "06-notifications");
  await page.keyboard.press("Escape");
});
await check("permission matrix renders 7 roles × 9 modules", async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin/permissions`);
  const cells = await page.locator("tbody td button").count();
  assert(cells === 63, `saw ${cells} cells`);
  await shot(page, "07-permission-matrix");
});
await check("admin users table lists 11 users, with the Project Head marked", async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin/users`);
  await page.getByText("11 of 11 rows").waitFor();
  await page.getByRole("row", { name: /Rajesh Iyer/ }).getByText("Project Head").waitFor();
  await page.getByRole("cell", { name: /Priya Raman/ }).click();
  await page.getByRole("dialog").getByText("TwinX Platform (BA)").waitFor();
  await shot(page, "08-admin-users-drawer");
  await page.keyboard.press("Escape");
});

console.log("RBAC");
const ux = await login(browser, "ux@twinx.dev");
await check("UX user does not see Backend or Settings in TwinX Platform sidebar", async () => {
  const { page } = ux;
  await page.goto(`${BASE}/p/TWX/overview`);
  const nav = page.getByRole("navigation", { name: "Project" });
  await nav.getByRole("link", { name: "UX" }).waitFor();
  assert((await nav.getByRole("link", { name: "Backend" }).count()) === 0, "Backend link visible");
  assert((await nav.getByRole("link", { name: "Settings" }).count()) === 0, "Settings link visible");
  await shot(page, "12-ux-user-sidebar");
});
await check("UX user gets 404 on the Backend URL", async () => {
  const res = await ux.page.goto(`${BASE}/p/TWX/backend`);
  assert(res.status() === 404, `status ${res.status()}`);
});
await check("UX user gets 404 on /admin", async () => {
  const res = await ux.page.goto(`${BASE}/admin/users`);
  assert(res.status() === 404, `status ${res.status()}`);
});
await check("project override: UX can view Backend in Asset Monitoring", async () => {
  const res = await ux.page.goto(`${BASE}/p/ASM/backend`);
  assert(res.status() === 200, `status ${res.status()}`);
});
const be = await login(browser, "be@twinx.dev");
await check("BE user cannot open a project they are not in", async () => {
  const res = await be.page.goto(`${BASE}/p/FSA/overview`);
  assert(res.status() === 404, `status ${res.status()}`);
});
await check("BE user only sees their 2 projects on the dashboard", async () => {
  await be.page.goto(`${BASE}/projects`);
  await be.page.getByRole("heading", { name: "TwinX Platform" }).waitFor();
  assert((await be.page.getByRole("heading", { name: "Field Service App" }).count()) === 0, "FSA visible");
});

console.log("Live permission change");
await check("admin sets BE → Backend to None, BE loses it, then restore", async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin/permissions`);
  await page.getByRole("button", { name: /Backend Developer, Backend: Edit/ }).click();
  await page.getByRole("menuitem", { name: /^None/ }).click();
  await page.getByText(/Backend Developer · Backend → None/).waitFor();
  const res = await be.page.goto(`${BASE}/p/TWX/backend`);
  assert(res.status() === 404, `BE still sees backend (status ${res.status()})`);
  await page.getByRole("button", { name: /Backend Developer, Backend: None/ }).click();
  await page.getByRole("menuitem", { name: /^Edit/ }).click();
  await page.getByText(/Backend Developer · Backend → Edit/).waitFor();
  const res2 = await be.page.goto(`${BASE}/p/TWX/backend`);
  assert(res2.status() === 200, `restore failed (status ${res2.status()})`);
});
await check("the change is in the audit log with before/after", async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin/audit`);
  await page.getByRole("cell", { name: /BE → BACKEND: NONE → EDIT/ }).first().click();
  await page.getByRole("dialog").getByText("Before").waitFor();
  await shot(page, "09-audit-diff");
  await page.keyboard.press("Escape");
});

console.log("Role dashboards");
const title = (page) => page.getByTestId("dashboard-title").innerText();
const flag = async (page, key) => Number((await page.locator(`[data-flag="${key}"] .text-2xl`).innerText()).trim());
await check("Project Head lands on the portfolio dashboard with every project", async () => {
  const { page, ctx } = await login(browser, "head@twinx.dev", { scale: 2 });
  assert((await title(page)) === "Portfolio dashboard", `title ${await title(page)}`);
  for (const k of ["TWX", "ASM", "FSA"]) await page.locator(`[data-testid="portfolio"] [data-project="${k}"]`).waitFor();
  assert((await flag(page, "approvals")) > 0, "no approvals");
  assert((await flag(page, "blocked")) > 0, "no blocked items");
  await page.getByTestId("workload").waitFor();
  await page.waitForTimeout(300);
  await shot(page, "20-dashboard-head");
  const res = await page.goto(`${BASE}/admin/users`);
  assert(res.status() === 404, `Project Head opened admin pages (status ${res.status()})`);
  const fsa = await page.goto(`${BASE}/p/FSA/requirements`);
  assert(fsa.status() === 200, `Project Head can't open FSA (status ${fsa.status()})`);
  await ctx.close();
});
await check("Project Head approves a requirement from the dashboard", async () => {
  const { page, ctx } = await login(browser, "head@twinx.dev");
  const before = await flag(page, "approvals");
  await page.getByRole("button", { name: "Approve TWX-REQ-004" }).click();
  await page.getByText("Approved TWX-REQ-004").waitFor();
  await page.waitForFunction((n) => Number(document.querySelector('[data-flag="approvals"] .text-2xl')?.textContent) === n - 1, before);
  await ctx.close();
});
await check("Project Manager sees sprint health, workload and team blockers", async () => {
  const { page, ctx } = await login(browser, "pm@twinx.dev", { scale: 2 });
  assert((await title(page)) === "Delivery dashboard", `title ${await title(page)}`);
  await page.getByTestId("sprint-health").getByText("Sprint 4").waitFor();
  await page.getByTestId("pm-attention").getByText("Alert severity endpoint").waitFor();
  await page.getByTestId("workload").getByText("Olu Adebayo").waitFor();
  assert((await page.locator('[data-testid="my-projects"] [data-project="FSA"]').count()) === 0, "PM sees FSA");
  await page.waitForTimeout(300);
  await shot(page, "21-dashboard-pm");
  await ctx.close();
});
await check("Product Owner sees approvals and the requirements pipeline", async () => {
  const { page, ctx } = await login(browser, "po@twinx.dev", { scale: 2 });
  assert((await title(page)) === "My work", `title ${await title(page)}`);
  await page.getByTestId("approvals").getByText("Alert rule editor").waitFor();
  await page.getByTestId("po-pipeline").waitFor();
  assert((await page.getByTestId("portfolio").count()) === 0, "PO sees the portfolio");
  await page.waitForTimeout(300);
  await shot(page, "22-dashboard-po");
  await ctx.close();
});
for (const [email, widget, text, file] of [
  ["fe@twinx.dev", "fe-builds", "My screens in build", "23-dashboard-fe"],
  ["be@twinx.dev", "be-apis", "My APIs", "24-dashboard-be"],
  ["ux@twinx.dev", "ux-designs", "My designs", "25-dashboard-ux"],
  ["ba@twinx.dev", "ba-requirements", "My requirements", "26-dashboard-ba"],
  ["architect@twinx.dev", "arch-bugs", "Critical and high bugs", "27-dashboard-architect"],
]) {
  await check(`${email.split("@")[0]} gets their own work, flags and role widget`, async () => {
    const { page, ctx } = await login(browser, email, { scale: 2 });
    await page.getByTestId(widget).getByText(text).waitFor();
    await page.getByTestId("action-flags").waitFor();
    assert((await page.locator('[data-testid="my-work"] [data-item]').count()) > 0, "no assigned work");
    assert((await page.getByTestId("approvals").count()) === (email.startsWith("architect") ? 1 : 0), "unexpected approvals widget");
    await page.waitForTimeout(300);
    await shot(page, file);
    await ctx.close();
  });
}
await check("UX user doesn't see Backend APIs on their dashboard", async () => {
  const { page, ctx } = await login(browser, "ux@twinx.dev");
  assert((await page.locator('[data-item^="TWX-API"]').count()) === 0, "UX sees TWX APIs");
  await ctx.close();
});

console.log("Dark mode");
const dark = await login(browser, "admin@twinx.dev", { dark: true, scale: 2 });
await check("dark mode renders projects and overview", async () => {
  const { page } = dark;
  await page.goto(`${BASE}/projects`);
  await page.getByRole("heading", { name: "Your projects" }).waitFor();
  await page.waitForTimeout(400);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await shot(page, "10-projects-dark");
  await page.goto(`${BASE}/p/TWX/overview`);
  await page.getByText("Open bugs").waitFor();
  await page.waitForTimeout(300);
  await shot(page, "11-overview-dark");
  assert(!bg.includes("255, 255, 255"), `body background is ${bg}`);
});

console.log("Requirements space (Phase 2)");
const ba = await login(browser, "ba@twinx.dev", { scale: 2 });
const po = await login(browser, "po@twinx.dev");
const drawer = (page) => page.getByRole("dialog");
let newReqUrl = "";
await check("BA creates a requirement with acceptance criteria; it gets the next ID", async () => {
  const { page } = ba;
  await page.goto(`${BASE}/p/TWX/requirements`);
  await page.getByRole("cell", { name: "TWX-REQ-001" }).waitFor();
  await shot(page, "20-requirements-register");
  await page.getByRole("button", { name: "New requirement" }).first().click();
  await page.fill("#rq-title", "Operators can mute an alert for 30 minutes");
  await page.getByLabel("Acceptance criterion 1").fill("Given an alert, when I mute it, then it stays hidden for 30 minutes");
  await page.getByRole("button", { name: "Create requirement" }).click();
  await drawer(page).getByText("TWX-REQ-011").waitFor({ timeout: 20000 });
  const ac = await drawer(page).getByLabel("Acceptance criterion 1").inputValue();
  assert(ac.startsWith("Given an alert, when I mute it"), `criterion is "${ac}"`);
  newReqUrl = page.url();
  assert(newReqUrl.includes("open="), "drawer URL not shareable");
});
await check("BA submits it; PO approves; it is locked with a v1 snapshot", async () => {
  await ba.page.getByRole("button", { name: "Submit for review" }).click();
  await drawer(ba.page).getByText("Waiting for the Product Owner’s review.").waitFor();
  await po.page.goto(newReqUrl);
  await drawer(po.page).getByRole("button", { name: "Approve" }).click();
  await drawer(po.page).getByText("Approved and locked").waitFor();
  await drawer(po.page).getByText(/approved by/).first().waitFor();
  await ba.page.goto(newReqUrl);
  await drawer(ba.page).getByText("Approved and locked").waitFor();
  assert(await ba.page.locator("#rq-edit-title").isDisabled(), "title still editable after approval");
});
await check("starting a new version reopens it as v2 draft", async () => {
  await drawer(ba.page).getByRole("button", { name: "Start new version" }).click();
  await drawer(ba.page).getByText("v2", { exact: true }).waitFor();
  assert(!(await ba.page.locator("#rq-edit-title").isDisabled()), "v2 not editable");
});
await check("PO request-changes needs a comment and notifies the owner", async () => {
  await drawer(ba.page).getByRole("button", { name: "Submit for review" }).click();
  await drawer(ba.page).getByText("Waiting for the Product Owner’s review.").waitFor();
  await po.page.goto(newReqUrl);
  await drawer(po.page).getByRole("button", { name: "Request changes" }).click();
  assert(await drawer(po.page).getByRole("button", { name: "Send back" }).isDisabled(), "Send back enabled without comment");
  await po.page.fill("#changes-note", "Say who can unmute it.");
  await drawer(po.page).getByRole("button", { name: "Send back" }).click();
  await drawer(po.page).getByText("Say who can unmute it.").first().waitFor();
});
await check("traceability shows linked screens, tasks and releases for TWX-REQ-004", async () => {
  const { page } = ba;
  await page.goto(`${BASE}/p/TWX/requirements`);
  await page.getByRole("cell", { name: "TWX-REQ-004" }).click();
  const d = drawer(page);
  await d.getByText("Alert rule editor").waitFor({ timeout: 20000 });
  await d.getByText("Wire alert API to list").waitFor();
  await d.getByText("v1.0.0").waitFor();
  await shot(page, "21-requirement-drawer");
});
await check("UX (view only) sees requirements but can't create or upload", async () => {
  const { page } = ux;
  await page.goto(`${BASE}/p/TWX/requirements`);
  await page.getByRole("cell", { name: "TWX-REQ-001" }).waitFor();
  assert((await page.getByRole("button", { name: "New requirement" }).count()) === 0, "New requirement visible to UX");
  const res = await page.request.post(`${BASE}/api/p/TWX/documents`, { multipart: { files: { name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("hello") } } });
  assert(res.status() === 403, `upload status ${res.status()}`);
});
let pdfPath = "";
await check("BA uploads a PDF: preview, extracted text, download", async () => {
  const { page } = ba;
  const { tmpdir } = await import("node:os");
  pdfPath = `${tmpdir()}/Escalation spec.pdf`;
  const gen = await browser.newPage();
  await gen.setContent("<h1>Escalation spec</h1><p>Critical alerts escalate to the shift lead after ten minutes.</p>");
  await gen.pdf({ path: pdfPath });
  await gen.close();
  await page.goto(`${BASE}/p/TWX/requirements/documents`);
  await page.getByText("Northwind alerting PRD").first().waitFor();
  await page.setInputFiles('input[aria-label="Choose files to upload"]', pdfPath);
  const d = drawer(page);
  await d.getByText(/characters from v1/).waitFor({ timeout: 30000 });
  await d.getByText(/characters from v1/).click();
  await d.getByText("Critical alerts escalate to the shift lead").waitFor();
  await d.locator("iframe").waitFor();
  const src = await d.locator("iframe").getAttribute("src");
  const inline = await page.request.get(`${BASE}${src.split("#")[0]}`);
  assert(inline.headers()["content-type"] === "application/pdf" && inline.headers()["content-disposition"].startsWith("inline"), "PDF not served inline");
  const dl = await page.request.get(`${BASE}${src.split("#")[0]}?download=1`);
  assert(dl.headers()["content-disposition"].startsWith("attachment"), "download not an attachment");
  await shot(page, "22-document-drawer");
});
await check("a fake PDF (wrong content) is rejected", async () => {
  const res = await ba.page.request.post(`${BASE}/api/p/TWX/documents`, { multipart: { files: { name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ not a pdf") } } });
  const body = await res.json();
  assert(res.status() === 400 && /doesn't look like a real PDF/.test(body.errors?.[0] ?? ""), `status ${res.status()} ${JSON.stringify(body)}`);
});
await check("upload a new version; v1 stays in history", async () => {
  const { page } = ba;
  await page.setInputFiles('input[aria-label="Choose a new version"]', pdfPath);
  await drawer(page).getByText("v2", { exact: true }).first().waitFor({ timeout: 30000 });
  await drawer(page).getByRole("button", { name: "Make current" }).waitFor();
});
await check("create a requirement from a document pre-fills the source", async () => {
  const { page } = ba;
  await drawer(page).getByRole("link", { name: "Create requirement from this" }).click();
  await page.getByRole("dialog", { name: "New requirement" }).waitFor();
  await page.getByRole("combobox", { name: "Source document" }).getByText("Escalation spec").waitFor();
  await page.keyboard.press("Escape");
});
await check("Cmd+K search finds text inside an uploaded PDF", async () => {
  const res = await ba.page.request.get(`${BASE}/api/p/TWX/search?q=shift%20lead`);
  const { hits } = await res.json();
  assert(hits.some((h) => h.type === "Document" && h.title === "Escalation spec"), JSON.stringify(hits.map((h) => h.title)));
});
await check("backlog tree shows epics → features → stories; BA adds a story", async () => {
  const { page } = ba;
  await page.goto(`${BASE}/p/TWX/requirements/backlog`);
  await page.getByText("Alerting and incident response").waitFor();
  await page.getByText(/I want to acknowledge an alert from the list/).waitFor();
  await shot(page, "23-backlog-tree");
  await page.getByRole("button", { name: "Story" }).nth(1).click();
  await page.fill("#st-as", "shift lead");
  await page.fill("#st-want", "to see who acknowledged each alert");
  await page.fill("#st-so", "I can follow up at handover");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await drawer(page).getByText("TWX-STORY-009").waitFor({ timeout: 20000 });
});
await check("PRD from a template autosaves", async () => {
  const { page } = ba;
  await page.goto(`${BASE}/p/TWX/requirements/prd`);
  await page.getByText("Alerting v1 PRD").waitFor();
  await page.getByRole("button", { name: "New document" }).first().click();
  await page.fill("#prd-title", "Escalation feature brief");
  await page.getByRole("radio", { name: /Feature brief/ }).click();
  await page.getByRole("button", { name: "Create" }).click();
  await page.waitForURL(/\/prd\/c/);
  await page.locator(".tx-prose").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Ten minutes, then the shift lead.");
  await page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.textContent?.includes("Saved"), null, { timeout: 15000 });
  await page.reload();
  await page.getByText("Ten minutes, then the shift lead.").waitFor();
  await shot(page, "24-prd-editor");
});
const darkBa = await login(browser, "ba@twinx.dev", { dark: true, scale: 2 });
await check("dark mode: register and document library", async () => {
  const { page } = darkBa;
  await page.goto(`${BASE}/p/TWX/requirements`);
  await page.getByRole("cell", { name: "TWX-REQ-001" }).waitFor();
  await page.waitForTimeout(300);
  await shot(page, "25-requirements-dark");
  await page.goto(`${BASE}/p/TWX/requirements/documents`);
  await page.getByText("Northwind alerting PRD").first().waitFor();
  await page.waitForTimeout(300);
  await shot(page, "26-documents-dark");
});

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
