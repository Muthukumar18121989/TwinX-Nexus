// Shared helpers for the end-to-end checks.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
import { mkdirSync } from "node:fs";

export const BASE = process.env.BASE_URL ?? "http://localhost:3000";
export const PASSWORD = "TwinX!demo2026";
const SHOTS = process.env.SCREENSHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let passed = 0, failed = 0;
export async function check(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message.split("\n")[0]}`); }
}
export function assert(c, msg) { if (!c) throw new Error(msg); }

export async function login(browser, email, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: opts.scale ?? 1, colorScheme: opts.dark ? "dark" : "light" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await Promise.all([page.waitForURL(/\/dashboard/), page.click('button[type="submit"]')]);
  return { ctx, page };
}
export const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
export const drawer = (page) => page.getByRole("dialog");
export const launch = () => chromium.launch();
export async function finish(browser) {
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
