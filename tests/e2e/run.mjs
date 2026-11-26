// Phase 1 end-to-end checks against a running server (default http://localhost:3000).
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
  await Promise.all([page.waitForURL(/\/projects/), page.click('button[type="submit"]')]);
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
await check("permission matrix renders 6 roles × 9 modules", async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin/permissions`);
  const cells = await page.locator("tbody td button").count();
  assert(cells === 54, `saw ${cells} cells`);
  await shot(page, "07-permission-matrix");
});
await check("admin users table lists 9 users", async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin/users`);
  await page.getByText("9 of 9 rows").waitFor();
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

console.log("Dark mode");
const dark = await login(browser, "admin@twinx.dev", { dark: true, scale: 2 });
await check("dark mode renders projects and overview", async () => {
  const { page } = dark;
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

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
