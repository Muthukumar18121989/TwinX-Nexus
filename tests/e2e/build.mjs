// End-to-end checks for the Frontend, Backend and Architecture modules (Phase 4). Expects a freshly seeded database.
// The pull request check needs the app started with GITHUB_API_URL=http://127.0.0.1:4545; this script answers there.
import { createServer } from "node:http";
import { BASE, assert, check, drawer, finish, launch, login, shot } from "./lib.mjs";

let prState = { state: "open", draft: false, merged_at: null, head: { ref: "feature/from-github" } };
const github = createServer((req, res) => {
  const ok = req.url === "/repos/acme/web/pulls/12";
  res.writeHead(ok ? 200 : 404, { "Content-Type": "application/json" }).end(JSON.stringify(ok ? prState : {}));
}).listen(4545, "127.0.0.1");
github.unref();

const browser = await launch();
const [fe, be, arch, ux] = await Promise.all(["fe", "be", "architect", "ux"].map((r) => login(browser, `${r}@twinx.dev`, { scale: 2 })));
const errors = [];
for (const { page } of [fe, be, arch, ux]) { page.on("pageerror", (e) => errors.push(e.message)); page.on("dialog", (d) => d.accept()); }
const go = (p, path) => p.page.goto(`${BASE}/p/TWX/${path}`);
const toast = (page, text) => page.locator("[data-sonner-toast]", { hasText: text }).first().waitFor({ timeout: 15000 });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const settle = async (page) => { await page.waitForLoadState("networkidle"); await page.waitForTimeout(400); };
const openRow = async (page, text) => { await page.getByRole("cell", { name: text }).first().click(); await drawer(page).waitFor(); };

console.log("Frontend");
await check("tracker lists every screen with its build state", async () => {
  await go(fe, "frontend");
  await fe.page.getByText("4 of 14 done").waitFor();
  await settle(fe.page); await shot(fe.page, "50-build-tracker");
});
await check("a tick on the checklist updates % complete", async () => {
  const { page } = fe;
  await openRow(page, /Work orders/);
  await drawer(page).getByLabel("API integrated").click();
  await page.waitForFunction(() => document.querySelector("#bd-buildPercent")?.value === "50");
  await settle(page); await shot(page, "51-build-drawer");
});
await check("a screen can't be Done with checks or a blocker open", async () => {
  const { page } = fe;
  await drawer(page).getByLabel("Status", { exact: true }).click();
  await page.getByRole("option", { name: "Done" }).click();
  await button(page, "Save changes").click();
  await toast(page, "Finish the checklist on TWX-SCR-010");
});
await check("a pasted pull request brings its status and branch from GitHub", async () => {
  const { page } = fe;
  await go(fe, "frontend"); await openRow(page, /Alert rule editor/);
  await drawer(page).locator("#bd-prUrl").fill("https://github.com/acme/web/pull/12");
  await button(page, "Save changes").click();
  await drawer(page).getByText("Open", { exact: true }).waitFor();
  assert((await drawer(page).locator("#bd-branch").inputValue()) === "feature/from-github", "branch not filled in");
  prState = { ...prState, state: "closed", merged_at: "2026-01-01T00:00:00Z" };
  await page.keyboard.press("Escape"); await button(page, "Check PRs").click();
  await toast(page, "Checked 1 pull request");
  await page.getByRole("cell").getByText("Merged", { exact: true }).waitFor();
});
await check("board: a screen moves by menu, and not before its design is approved", async () => {
  const { page } = fe;
  await go(fe, "frontend?view=board");
  await button(page, "Move Asset detail").click();
  await page.getByRole("menuitem", { name: "QA", exact: true }).click();
  await page.locator('[data-column="QA"] [data-card="TWX-SCR-005"]').waitFor();
  await button(page, "Move Reports").click();
  await page.getByRole("menuitem", { name: "In progress", exact: true }).click();
  await toast(page, "design isn't approved");
  await page.locator('[data-column="NOT_STARTED"] [data-card="TWX-SCR-011"]').waitFor();
  await settle(page); await shot(page, "52-build-board");
});
await check("design and build sit side by side, and a new screenshot can be added", async () => {
  const { page } = fe;
  await go(fe, "frontend/TWX-SCR-003");
  await settle(page); await shot(page, "53-compare");
  const imgs = await page.locator("main figure img").evaluateAll((e) => e.map((i) => i.naturalWidth));
  assert(imgs.length === 2 && imgs.every((w) => w > 600), `images: ${imgs}`);
  await page.getByLabel("Choose a build screenshot").setInputFiles("prisma/seed/screens/dashboard.webp");
  await toast(page, "Screenshot added");
});
await check("a designer passes design QA but can't edit the build", async () => {
  const { page } = ux;
  await go(ux, "frontend"); await openRow(page, /TWX-SCR-003/);
  assert(await drawer(page).getByLabel("UI built").isDisabled(), "designer can tick UI built");
  assert((await button(page, "Save changes").count()) === 0, "designer sees Save");
  await drawer(page).getByLabel("Design QA passed").click();
  await page.waitForFunction(() => document.querySelector("#bd-buildPercent")?.value === "100");
});

await check("APIs can be linked to a screen", async () => {
  const { page } = fe;
  await go(fe, "frontend"); await openRow(page, /Work orders/);
  await button(page, "Link APIs").click();
  await page.getByText(/GET \/api\/assets$/).last().click();
  await button(page, "Save links").click(); await toast(page, "Links updated");
  await drawer(page).getByRole("link", { name: "GET /api/assets", exact: true }).waitFor();
});

console.log("Backend");
const SPEC = JSON.stringify({ openapi: "3.0.3", info: { title: "TwinX API", version: "2.0" }, paths: {
  "/api/assets/{assetId}": { get: { summary: "One asset", responses: { 200: { content: { "application/json": { schema: { type: "object", properties: { id: { type: "string" } } } } } } } } },
  "/api/sites": { get: { summary: "Lists sites", responses: { 200: { content: { "application/json": { schema: { type: "array" } } } } } }, post: { summary: "Adds a site", responses: { 201: {} } } },
} });
await check("API tracker shows contracts, tests and environments", async () => {
  await go(be, "backend");
  await be.page.getByText("/api/alerts/{id}/severity").waitFor();
  await settle(be.page); await shot(be.page, "54-api-tracker");
  await openRow(be.page, /GET \/api\/telemetry|\/api\/telemetry/); await settle(be.page); await shot(be.page, "55-api-drawer");
});
await check("a new API continues the code sequence", async () => {
  const { page } = be;
  await go(be, "backend"); await button(page, "New API").click();
  await page.fill("#na-path", "/api/sensors"); await button(page, "Add API").click();
  await toast(page, "API added");
  await drawer(page).getByText("TWX-API-008").waitFor();
});
await check("OpenAPI import previews, then adds and updates", async () => {
  const { page } = be;
  await go(be, "backend"); await button(page, "Import OpenAPI").click();
  await page.getByLabel("Choose an OpenAPI file").setInputFiles({ name: "api.json", mimeType: "application/json", buffer: Buffer.from(SPEC) });
  await page.getByRole("button", { name: "Import 3 endpoints" }).waitFor();
  await page.getByText(/TWX-API-002: /).waitFor();
  await settle(page); await shot(page, "56-openapi-import");
  await button(page, "Import 3 endpoints").click();
  await toast(page, "2 added, 1 updated");
  await page.getByText("/api/sites").first().waitFor();
  await openRow(page, /\/api\/assets\/\{assetId\}/);
  await drawer(page).getByText("Draft", { exact: true }).waitFor(); // was approved, and its contract changed
});
await check("architect sends a contract back with a note", async () => {
  const { page } = arch;
  await go(arch, "backend"); await openRow(page, /\/severity/);
  await button(page, "Request changes").click();
  await page.getByRole("textbox", { name: /change/i }).last().fill("Return the old severity too.");
  await page.getByRole("button", { name: /^Send/ }).last().click();
  await drawer(page).getByText("Return the old severity too.").first().waitFor();
});
await check("services and databases: add one", async () => {
  const { page } = be;
  await go(be, "backend/services");
  await page.getByText("Telemetry database").waitFor(); await settle(page); await shot(page, "57-services");
  await button(page, "New service").click();
  await page.fill("#sv-name", "Report service"); await page.fill("#sv-tables", "reports, report_runs");
  await drawer(page).locator('button[type="submit"]').click();
  await page.getByRole("cell", { name: "Report service" }).waitFor();
});

console.log("Architecture");
await check("decisions show their real status", async () => {
  await go(arch, "architecture");
  await arch.page.getByRole("cell", { name: "Superseded" }).waitFor();
  await settle(arch.page); await shot(arch.page, "58-decisions");
});
await check("a decision goes from draft to approved", async () => {
  const dev = be.page, { page } = arch;
  await go(be, "architecture"); await openRow(dev, "Split reports into their own service");
  assert((await button(dev, "Submit for review").count()) === 0 || (await drawer(dev).locator("#ae-decision").count()) === 1, "inconsistent edit rights");
  await openRow(page, "Split reports into their own service");
  await page.fill("#ae-decision", "Give reports their own service and read replica."); await page.fill("#ae-consequences", "Another service to run.");
  await button(page, "Save changes").click(); await toast(page, "Saved");
  await button(page, "Submit for review").click(); await toast(page, "Submitted for sign-off");
  await button(page, "Approve").click(); await toast(page, "Decision approved");
  await drawer(page).getByText("It stays on record").waitFor();
  assert((await page.locator("#ae-title").count()) === 0, "an approved decision can still be edited");
  await settle(page); await shot(page, "59-decision-drawer");
});
await check("Mermaid diagrams are drawn, and a new one can be added", async () => {
  const { page } = arch;
  await go(arch, "architecture/diagrams");
  await page.locator("main svg[id^=mmd]").nth(2).waitFor(); await settle(page); await shot(page, "60-diagrams");
  await button(page, "New diagram").click(); await page.fill("#nd-title", "Deploy pipeline"); await button(page, "Add diagram").click();
  await drawer(page).locator("svg[id^=mmd]").waitFor(); await settle(page); await shot(page, "61-diagram-drawer");
  await page.fill("#dg-source", "flowchart LR\n  a[[["); await drawer(page).getByRole("alert").waitFor();
});
await check("image diagrams upload; unsafe links and files are refused", async () => {
  const { page } = arch;
  await go(arch, "architecture/diagrams"); await button(page, "New diagram").click();
  await page.getByRole("radio", { name: "draw.io" }).click(); await page.fill("#nd-title", "Network"); await page.fill("#nd-link", "https://example.com/x");
  await button(page, "Add diagram").click(); await toast(page, "Paste a draw.io link");
  await page.getByRole("radio", { name: "Image" }).click();
  assert((await page.locator("[data-sonner-toast]", { hasText: "Choose an image" }).count()) === 0, "switching the type submitted the form");
  await page.setInputFiles("#nd-file", { name: "x.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  const refused = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/diagrams"));
  await button(page, "Add diagram").click(); assert((await refused).status() === 400, "a fake image was accepted");
  await page.setInputFiles("#nd-file", "prisma/seed/screens/plant-overview.webp");
  await button(page, "Add diagram").click();
  await drawer(page).locator('img[alt="Network"]').waitFor();
  await page.waitForFunction(() => document.querySelector('[role=dialog] img[alt="Network"]')?.naturalWidth > 600);
});
for (const [slug, text, file] of [["stack", "TimescaleDB", "62-stack"], ["environments", "UAT", "63-environments"], ["integrations", "SAP Plant Maintenance", "64-integrations"], ["nfrs", "Telemetry queries stay fast", "65-quality-targets"]])
  await check(`register: ${slug}`, async () => { await go(arch, `architecture/${slug}`); await arch.page.getByRole("cell", { name: text, exact: true }).first().waitFor(); await settle(arch.page); await shot(arch.page, file); });
await check("register: add an entry", async () => {
  const { page } = arch;
  await go(arch, "architecture/stack"); await page.getByRole("button", { name: /technology/i }).first().click();
  await page.fill("#rg-name", "OpenTelemetry"); await button(page, "Add").click(); await toast(page, "Added OpenTelemetry");
  await page.getByRole("cell", { name: "OpenTelemetry" }).waitFor();
});
await check("sign-offs: the architect approves from one list, a developer only looks", async () => {
  const { page } = arch;
  await go(arch, "architecture/sign-offs"); await page.locator('[data-item="TWX-ADR-004"]').waitFor(); await settle(page); await shot(page, "66-sign-offs");
  await go(be, "architecture/sign-offs"); await be.page.locator('[data-item="TWX-ADR-004"]').waitFor();
  assert((await be.page.getByRole("button", { name: /^(Approve|Sign off) / }).count()) === 0, "a developer can approve");
  await button(page, "Approve TWX-ADR-004").click(); await toast(page, "Approved TWX-ADR-004");
  await page.getByText("No decisions are waiting.").waitFor();
});

console.log("Permissions");
await check("server refuses what a role can't do", async () => {
  const status = async (p, method, path, opts = {}) => (await p.page.request[method](`${BASE}/api/p/TWX/${path}`, opts)).status();
  const file = { name: "a.webp", mimeType: "image/webp", buffer: Buffer.from("x") };
  const got = [
    (await ux.page.goto(`${BASE}/p/TWX/backend/services`)).status(), await status(ux, "post", "apis/import", { data: { text: SPEC } }), await status(fe, "post", "apis/import", { data: { text: SPEC } }),
    await status(ux, "post", "diagrams", { multipart: { file } }), await status(arch, "get", "diagrams/nope"), await status(arch, "get", "build-shots/nope"), (await arch.page.goto(`${BASE}/p/TWX/architecture/nope`)).status(),
  ];
  assert(got.join() === "404,403,403,403,404,404,404", got.join());
});

console.log("Dark mode and phone");
const dark = await login(browser, "architect@twinx.dev", { dark: true, scale: 2 });
await check("dark mode", async () => {
  const { page } = dark;
  for (const [path, name] of [["frontend?view=board", "67-board-dark"], ["backend", "68-apis-dark"], ["architecture", "69-decisions-dark"], ["architecture/diagrams", "70-diagrams-dark"], ["frontend/TWX-SCR-003", "71-compare-dark"]]) {
    await go(dark, path); await settle(page); if (path.endsWith("diagrams")) await page.locator("main svg[id^=mmd]").nth(2).waitFor(); await shot(page, name);
  }
});
await check("pages don't scroll sideways on a phone", async () => {
  await dark.page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["frontend", "backend", "architecture", "architecture/diagrams", "architecture/sign-offs", "frontend/TWX-SCR-003"]) {
    await go(dark, path); await settle(dark.page);
    const over = await dark.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (path.endsWith("sign-offs")) await shot(dark.page, "72-sign-offs-phone-dark");
    assert(over <= 0, `${path} is ${over}px too wide`);
  }
});
await check("no page errors along the way", async () => assert(!errors.length, errors.join(" | ")));

github.close();
await finish(browser);
