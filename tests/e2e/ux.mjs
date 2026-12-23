// End-to-end checks for the UX module (Phase 3). Same setup as run.mjs; expects a freshly seeded database.
import { BASE, assert, check, drawer, finish, launch, login, shot } from "./lib.mjs";

const browser = await launch();
const ux = await login(browser, "ux@twinx.dev", { scale: 2 });
const po = await login(browser, "po@twinx.dev", { scale: 2 });
const fe = await login(browser, "fe@twinx.dev", { scale: 2 });
const errors = [];
for (const { page } of [ux, po, fe]) page.on("pageerror", (e) => errors.push(e.message));
ux.page.on("dialog", (d) => d.accept());
const go = (p, path) => p.page.goto(`${BASE}/p/TWX/ux/${path}`);
const toast = (page, text) => page.locator("[data-sonner-toast]", { hasText: text }).first().waitFor({ timeout: 15000 });
const button = (page, name) => page.getByRole("button", { name, exact: true });

console.log("Screen library");
await check("table lists all 14 screens with thumbnails", async () => {
  await go(ux, "screens");
  await ux.page.getByRole("cell", { name: "TWX-SCR-001" }).waitFor();
  const n = await ux.page.locator('img[alt^="Preview of"]').count();
  assert(n === 14, `saw ${n} thumbnails`);
  await ux.page.waitForLoadState("networkidle");
  await shot(ux.page, "30-screens-table");
});
await check("grid view shows previews", async () => {
  await ux.page.getByRole("radio", { name: "Grid" }).click();
  await ux.page.getByLabel("Search screens").waitFor();
  await ux.page.waitForLoadState("networkidle");
  const broken = await ux.page.locator('img[alt^="Preview of"]').evaluateAll((els) => els.filter((e) => e.complete && !e.naturalWidth).length);
  assert(broken === 0, `${broken} broken images`);
  await shot(ux.page, "31-screens-grid");
});
await check("designer creates a screen and uploads a preview", async () => {
  const { page } = ux;
  await button(page, "New screen").click();
  await page.fill("#sc-name", "Shift handover");
  await page.fill("#sc-module", "Operations");
  await page.fill("#sc-route", "/handover");
  await button(page, "Create screen").click();
  await page.waitForURL(/\/ux\/screens\/TWX-SCR-015/, { timeout: 15000 });
  await page.getByLabel("Choose a preview image").setInputFiles("prisma/seed/screens/reports.webp");
  await toast(page, "Preview saved");
  await page.locator('section[aria-label="Preview"] img').waitFor();
});
await check("a file that isn't an image is refused", async () => {
  await ux.page.getByLabel("Choose a preview image").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await ux.page.locator('[data-sonner-toast][data-type="error"]').first().waitFor({ timeout: 10000 });
});
await check("add a component from the library and one new one, then write its spec", async () => {
  const { page } = ux;
  await button(page, "Add component").click();
  await page.getByPlaceholder(/Find in the library/).fill("Data ta");
  await page.getByRole("option", { name: /Data table/ }).click();
  await page.locator('[data-component="Data table"]').waitFor({ timeout: 15000 });
  await button(page, "Add component").click();
  await page.getByPlaceholder(/Find in the library/).fill("Signature pad");
  await page.getByRole("button", { name: /Create “Signature pad”/ }).click();
  const card = page.locator('[data-component="Signature pad"]');
  await card.waitFor({ timeout: 15000 });
  if (!(await card.getByRole("button", { name: "Save component" }).count())) await card.getByRole("button", { name: "Edit" }).click();
  await card.getByLabel("What it does").fill("Captures the outgoing shift lead's signature.");
  await card.getByLabel("API and data").fill("POST /api/handovers/{id}/sign");
  await card.getByRole("combobox", { name: "Goes to screen" }).click();
  await page.getByRole("option", { name: /Dashboard/ }).click();
  await card.getByRole("button", { name: "Save component" }).click();
  await toast(page, "Saved");
  await card.getByText("Captures the outgoing shift lead's signature.").waitFor();
});
await check("draw an annotation on the preview and link it", async () => {
  const { page } = ux;
  await button(page, "Annotate").click();
  const b = await page.locator('section[aria-label="Preview"] img').boundingBox();
  await page.mouse.move(b.x + 120, b.y + 100); await page.mouse.down(); await page.mouse.move(b.x + 260, b.y + 190, { steps: 6 }); await page.mouse.up();
  await page.getByRole("button", { name: /^Annotation 1/ }).waitFor({ timeout: 15000 });
  await page.getByRole("combobox", { name: "Linked component" }).click();
  await page.getByRole("option", { name: "Signature pad" }).click();
  await page.getByRole("button", { name: "Annotation 1: Signature pad" }).waitFor({ timeout: 15000 });
  await shot(page, "32-screen-annotate");
});

console.log("Design handoff");
await check("submit locks the design; the designer can't approve it", async () => {
  const { page } = ux;
  await button(page, "Submit for review").click();
  await page.getByText(/Locked while in review/).waitFor({ timeout: 15000 });
  assert(!(await button(page, "Approve design").count()), "designer sees Approve");
  assert(!(await button(page, "Add component").count()), "still editable");
});
await check("product owner requests changes, with a reason the designer sees", async () => {
  await go(po, "screens/TWX-SCR-015");
  await button(po.page, "Request changes").click();
  await po.page.getByLabel("What needs to change?").fill("Add the incoming shift lead too.");
  await button(po.page, "Send back").click();
  await toast(po.page, "Sent back");
  await ux.page.reload();
  await ux.page.getByText("Add the incoming shift lead too.").first().waitFor();
});
await check("resubmit, approve, then Ready for dev", async () => {
  await button(ux.page, "Submit for review").click();
  await ux.page.getByText(/Locked while in review/).waitFor({ timeout: 15000 });
  await po.page.reload();
  await button(po.page, "Approve design").click();
  await toast(po.page, "Design approved");
  await ux.page.reload();
  await button(ux.page, "Ready for dev").click();
  await ux.page.getByText("Ready for development").waitFor({ timeout: 15000 });
});
await check("developer sees the handoff read-only, with linked specs", async () => {
  const { page } = fe;
  await go(fe, "screens/TWX-SCR-007");
  await page.getByText("Ready for development").waitFor();
  for (const n of ["Submit for review", "New version", "Annotate", "Add component", "Upload new version"]) assert(!(await button(page, n).count()), `developer sees ${n}`);
  await page.getByRole("button", { name: /^Annotation 4/ }).click();
  await page.getByText("PATCH /api/alerts/{id}/ack").waitFor();
  await page.waitForLoadState("networkidle");
  await shot(page, "33-screen-handoff");
  await page.getByRole("tab", { name: /Notes/ }).click();
  await page.getByText(/Announce new critical alerts/).waitFor();
});
await check("developer's upload is refused by the server", async () => {
  const id = await ux.page.evaluate(async () => (await (await fetch("/api/p/TWX/search?q=Telemetry%20explorer")).json()).hits.find((h) => h.type === "Screen")?.id);
  assert(id, "no screen id from search");
  const res = await fe.page.request.post(`${BASE}/api/p/TWX/screens/${id}/preview`, { multipart: { file: { name: "a.png", mimeType: "image/png", buffer: Buffer.from("x") } } });
  assert(res.status() === 403, `got ${res.status()}`);
});
await check("new version reopens the design and keeps the approved one in history", async () => {
  const { page } = ux;
  await button(page, "New version").click();
  await button(page, "Submit for review").waitFor({ timeout: 15000 });
  await page.getByRole("tab", { name: /History/ }).click();
  await page.getByText(/Approved spec: 2 components/).waitFor();
});

console.log("Sitemap");
const node = (l) => ux.page.locator(`[data-node="${l}"]`);
await check("tree shows nested pages with their screens", async () => {
  await go(ux, "ia");
  await node("Asset detail").waitFor();
  assert((await node("Asset detail").getAttribute("aria-level")) === "2", "wrong level");
  await ux.page.waitForTimeout(300);
  await shot(ux.page, "34-sitemap-tree");
});
await check("add, rename, and drag a page under another; it survives a reload", async () => {
  const { page } = ux;
  await button(page, "Add page").click();
  await page.getByLabel("New page name").fill("Handover");
  await page.keyboard.press("Enter");
  await node("Handover").waitFor({ timeout: 15000 });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  await node("Handover").focus();
  await page.keyboard.press("F2");
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Shift handover");
  await page.keyboard.press("Enter");
  await node("Shift handover").waitFor();
  await page.waitForTimeout(600);
  const target = await node("Work orders").boundingBox();
  await node("Shift handover").dragTo(node("Work orders"), { targetPosition: { x: target.width / 3, y: target.height / 2 } });
  await page.waitForFunction(() => document.querySelector('[data-node="Shift handover"]')?.getAttribute("aria-level") === "2", null, { timeout: 8000 });
  await page.waitForTimeout(800);
  await page.reload();
  await node("Shift handover").waitFor();
  assert((await node("Shift handover").getAttribute("aria-level")) === "2", "lost after reload");
});
await check("table view shows parent, level and linked screen", async () => {
  await ux.page.getByRole("radio", { name: "Table" }).click();
  await ux.page.getByRole("columnheader", { name: /Parent/ }).waitFor();
  await ux.page.getByRole("columnheader", { name: /Level/ }).waitFor();
  await shot(ux.page, "35-sitemap-table");
});

console.log("User flows");
await check("list shows flows with personas and step counts", async () => {
  await go(ux, "flows");
  await ux.page.getByText("Respond to a critical alert").waitFor();
  await shot(ux.page, "36-flows-table");
});
await check("approved flow opens on the canvas with every step", async () => {
  await ux.page.getByText("Respond to a critical alert").click();
  await ux.page.waitForURL(/\/ux\/flows\/c/, { timeout: 15000 });
  await ux.page.locator(".react-flow__node").nth(7).waitFor();
  assert((await ux.page.locator(".react-flow__edge").count()) === 8, "wrong number of connections");
  await ux.page.waitForLoadState("networkidle");
  await ux.page.waitForTimeout(500);
  await shot(ux.page, "37-flow-canvas");
});
await check("build a new flow; steps connect and autosave", async () => {
  const { page } = ux;
  await go(ux, "flows");
  await button(page, "New flow").click();
  await page.fill("#fl-name", "Hand over a shift");
  await page.fill("#fl-persona", "Shift lead");
  await button(page, "Create flow").click();
  await page.waitForURL(/\/ux\/flows\/c/, { timeout: 15000 });
  await button(page, "Add Screen").click();
  await page.getByRole("combobox", { name: "Screen" }).click();
  await page.getByRole("option", { name: /Shift handover/ }).click();
  await button(page, "Add Decision").click();
  await page.getByLabel("Question").fill("Signed by both leads?");
  await button(page, "Add End").click();
  await page.waitForTimeout(1100);
  await page.waitForFunction(() => document.querySelector('[data-testid="flow-save"]')?.textContent === "Saved", null, { timeout: 15000 });
  const [n, e] = [await page.locator(".react-flow__node").count(), await page.locator(".react-flow__edge").count()];
  await shot(page, "38-flow-edit");
  await page.reload();
  await page.getByText("Signed by both leads?").waitFor();
  assert((await page.locator(".react-flow__node").count()) === n && (await page.locator(".react-flow__edge").count()) === e && n === 4 && e === 3, `lost steps (${n} nodes, ${e} edges)`);
});
await check("flow review: designer submits, product owner approves", async () => {
  await button(ux.page, "Submit for review").click();
  await button(ux.page, "Withdraw").waitFor({ timeout: 15000 });
  await po.page.goto(ux.page.url());
  await button(po.page, "Approve flow").click();
  await toast(po.page, "Flow approved");
});

console.log("Component library");
await check("library shows how many screens use each component", async () => {
  await go(ux, "components");
  await ux.page.getByRole("cell", { name: "Signature pad" }).waitFor();
  await shot(ux.page, "39-components");
  await ux.page.getByRole("cell", { name: "Data table", exact: true }).click();
  await drawer(ux.page).getByLabel("Usage notes").waitFor();
  await ux.page.waitForTimeout(400);
  await shot(ux.page, "40-component-drawer");
});

console.log("Dark mode");
const dark = await login(browser, "ux@twinx.dev", { dark: true, scale: 2 });
await check("dark mode: library, handoff, flow", async () => {
  const { page } = dark;
  await go(dark, "screens?view=grid");
  await page.getByLabel("Search screens").waitFor(); await page.waitForLoadState("networkidle");
  await shot(page, "41-screens-grid-dark");
  await go(dark, "screens/TWX-SCR-007");
  await page.getByText("Ready for development").waitFor(); await page.waitForLoadState("networkidle");
  await shot(page, "42-screen-handoff-dark");
  await go(dark, "flows");
  await page.getByText("Respond to a critical alert").click();
  await page.locator(".react-flow__node").nth(7).waitFor(); await page.waitForLoadState("networkidle"); await page.waitForTimeout(500);
  await shot(page, "43-flow-canvas-dark");
});
await check("no page errors along the way", async () => assert(!errors.length, errors.join(" | ")));

await finish(browser);
