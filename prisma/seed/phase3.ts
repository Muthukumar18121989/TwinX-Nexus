// Phase 3 demo data for the UX module: previews, component specs with hotspots, a sitemap, user flows
// and a component library. Additive and idempotent: runs once, only while the TWX project has none of it,
// and never overwrites a value someone has already filled in.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import type { FlowNodeKind, Prisma, PrismaClient } from "@prisma/client";

const ago = (d: number) => new Date(Date.now() - d * 24 * 3600 * 1000);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

type LibraryItem = [name: string, type: string, variants: string[], states: string[], usage: string, props: [string, string, string][]];
const LIBRARY: LibraryItem[] = [
  ["Button", "Action", ["Primary", "Secondary", "Danger"], ["default", "hover", "focus", "disabled", "loading"], "One primary button per view. Use Danger only when the action can't be undone.", [["variant", "primary | secondary | danger", "primary"], ["loading", "boolean", "false"], ["onClick", "() => void", ""]]],
  ["Text field", "Input", ["Default", "Search", "Password"], ["default", "focus", "disabled", "error"], "Always give it a visible label. Show the error under the field, not only in colour.", [["label", "string", ""], ["error", "string", ""], ["type", "text | search | password", "text"]]],
  ["Select", "Input", ["Default", "Multi"], ["default", "focus", "disabled", "error"], "For 5 or more options. Use a segmented control for fewer.", [["options", "Option[]", "[]"], ["value", "string", ""]]],
  ["Data table", "Data display", ["Comfortable", "Compact"], ["default", "loading", "empty", "error"], "Sortable headers and a sticky first column. Show 50 rows, then page.", [["columns", "Column[]", "[]"], ["rows", "Row[]", "[]"], ["onRowClick", "(row) => void", ""]]],
  ["Status chip", "Data display", ["Critical", "Warning", "Healthy", "Info"], ["default"], "Colour is never the only signal: always include the word.", [["tone", "critical | warning | healthy | info", "info"]]],
  ["KPI card", "Data display", ["With trend", "Plain"], ["default", "loading"], "Up to four in a row. The number is the live value; the trend compares with the previous period.", [["label", "string", ""], ["value", "string", ""], ["trend", "string", ""]]],
  ["Line chart", "Data display", ["Single", "Multi-signal"], ["default", "loading", "empty", "error"], "Draw the threshold line whenever the signal has one.", [["series", "Series[]", "[]"], ["threshold", "number", ""]]],
  ["Side navigation", "Navigation", ["Expanded", "Collapsed"], ["default", "hover", "focus"], "Collapses to icons below 1024px.", [["items", "NavItem[]", "[]"], ["active", "string", ""]]],
  ["Tabs", "Navigation", ["Underline"], ["default", "hover", "focus"], "For views of the same record. Arrow keys move between tabs.", [["tabs", "Tab[]", "[]"]]],
  ["Toggle", "Input", ["Default"], ["default", "focus", "disabled"], "Takes effect at once, with no Save button.", [["checked", "boolean", "false"]]],
  ["3D canvas", "Media", ["Live", "Static"], ["default", "loading", "error"], "Fall back to the static image when WebGL isn't available.", [["modelUrl", "string", ""], ["pins", "SensorPin[]", "[]"]]],
  ["Kanban column", "Layout", ["Default"], ["default", "empty"], "Cards can be moved by drag or from their menu.", [["title", "string", ""], ["cards", "Card[]", "[]"]]],
  ["Toast", "Feedback", ["Success", "Error"], ["default"], "Confirms something the user did. Disappears after 5 seconds, except errors.", [["message", "string", ""]]],
];

type Spec = { use: string; as?: string; variant?: string; states?: string[]; does?: string; rules?: string; api?: string; acts?: string; to?: string; box?: [number, number, number, number]; note?: string };
type ScreenDef = { specs: Spec[]; notes?: [desktop: string, tablet: string, mobile: string]; a11y?: string };
// Boxes are pixels on the 1280 × 800 previews.
const SCREENS: Record<string, ScreenDef> = {
  Login: {
    specs: [
      { use: "Text field", as: "Work email", does: "Takes the user's work email.", rules: "Required. Must be a valid email address.", states: ["default", "focus", "error"], box: [806, 290, 372, 42] },
      { use: "Text field", as: "Password", variant: "Password", does: "Takes the password. The eye icon shows or hides it.", rules: "Required.", states: ["default", "focus", "error"], box: [806, 360, 372, 42] },
      { use: "Button", as: "Sign in", variant: "Primary", does: "Signs in and opens the dashboard.", api: "POST /api/auth/login", acts: "Enter in either field submits. Shows a spinner and stays disabled until the reply.", to: "Dashboard", states: ["default", "hover", "loading", "disabled"], box: [806, 426, 372, 44], note: "After 5 failed tries, lock for 15 minutes and say so." },
      { use: "Button", as: "Single sign-on buttons", variant: "Secondary", does: "Starts Microsoft or Google sign-in.", api: "GET /api/auth/sso/{provider}", box: [806, 520, 372, 88] },
    ],
    notes: ["Split view: brand panel left, form right, form 360px wide.", "Brand panel shrinks to a third.", "Brand panel is hidden. Form fills the width with 24px margins."],
    a11y: "Focus starts on Work email. Errors are announced and linked to their field. Don't say whether the email or the password was wrong.",
  },
  "Forgot password": { specs: [{ use: "Text field", as: "Work email", rules: "Required. Must be a valid email address." }, { use: "Button", as: "Send reset link", variant: "Primary", does: "Emails a link that works for 30 minutes. Shows the same message whether or not the account exists.", api: "POST /api/auth/reset" }], a11y: "The confirmation message takes focus after sending." },
  Dashboard: {
    specs: [
      { use: "KPI card", as: "Plant KPIs", variant: "With trend", does: "Assets online, active alerts, open work orders and average health.", api: "GET /api/dashboard/summary, refreshed every 30 s", states: ["default", "loading"], box: [238, 112, 1012, 112] },
      { use: "Line chart", as: "Energy use", variant: "Single", does: "Energy use for the chosen period.", api: "GET /api/telemetry?signal=energy", states: ["default", "loading", "empty"], box: [238, 240, 664, 298] },
      { use: "Data table", as: "Needs attention", variant: "Compact", does: "The four worst assets right now.", api: "GET /api/alerts?limit=4&sort=severity", acts: "A row opens the asset.", to: "Asset detail", box: [918, 240, 332, 298] },
      { use: "Side navigation", variant: "Expanded", box: [0, 0, 208, 340] },
    ],
    notes: ["Four KPI cards in one row.", "KPI cards two by two. Chart full width.", "Everything stacks: attention list first, then KPIs, then the chart."],
    a11y: "Live values update politely (aria-live) at most once every 30 seconds.",
  },
  "Asset list": {
    specs: [
      { use: "Text field", as: "Asset search", variant: "Search", does: "Finds assets by tag or name. An exact tag match comes first.", api: "GET /api/assets?q=" },
      { use: "Data table", as: "Asset table", variant: "Comfortable", does: "All assets the user can see.", api: "GET /api/assets", acts: "A row opens the asset.", to: "Asset detail", states: ["default", "loading", "empty", "error"] },
      { use: "Status chip", as: "Health status" },
    ],
    notes: ["All five columns.", "Hides Area.", "Becomes a list of cards with tag, name and status."],
  },
  "Asset detail": {
    specs: [
      { use: "Button", as: "Create work order", variant: "Primary", does: "Opens a new work order with this asset filled in.", acts: "Only shown to people who can edit work orders.", to: "Work orders", box: [1086, 24, 166, 40] },
      { use: "Button", as: "Open 3D view", variant: "Secondary", to: "Asset 3D viewer", box: [958, 24, 122, 40] },
      { use: "Tabs", as: "Asset sections", variant: "Underline", does: "Overview, Sensors, Alerts, Maintenance, Documents. The open tab is in the URL.", box: [236, 82, 1016, 34] },
      { use: "Line chart", as: "Bearing temperature", variant: "Single", does: "The last 24 hours, with the limit drawn at 80 °C.", api: "GET /api/telemetry?asset={id}&signal=bearing_temp", box: [238, 136, 658, 340], note: "Turn the line red only while it's above the limit." },
    ],
    notes: ["Chart two thirds, details one third.", "Details move below the chart.", "Tabs scroll sideways. Action buttons move to a bar at the bottom."],
    a11y: "Give the chart a text summary: current value, limit, and whether it's over.",
  },
  "Asset 3D viewer": { specs: [{ use: "3D canvas", variant: "Live", does: "Rotates and zooms with mouse, touch or the buttons.", api: "GET /api/assets/{id}/model, live values over WebSocket", states: ["default", "loading", "error"] }, { use: "Toggle", as: "Layer toggles", does: "Shows or hides casing, sensors, pipework and wiring." }], notes: ["Layers panel stays open.", "Layers panel opens from a button.", "Static image with a list of sensor values."] },
  Alerts: {
    specs: [
      { use: "Text field", as: "Search alerts", variant: "Search", does: "Filters as you type.", box: [238, 96, 324, 40] },
      { use: "Data table", as: "Alert inbox", variant: "Comfortable", does: "Newest critical alerts first. New ones slide in at the top without a refresh.", api: "GET /api/alerts, then live updates over WebSocket", acts: "A row opens the asset.", to: "Asset detail", states: ["default", "loading", "empty", "error"], box: [238, 150, 1012, 404] },
      { use: "Status chip", as: "Severity", variant: "Critical", box: [246, 184, 86, 366] },
      { use: "Button", as: "Acknowledge", variant: "Secondary", does: "Records who took the alert and when.", api: "PATCH /api/alerts/{id}/ack", acts: "Changes at once and rolls back if the save fails.", states: ["default", "hover", "loading", "disabled"], box: [1052, 180, 128, 90], note: "Waiting on the severity endpoint before critical alerts can escalate." },
      { use: "Toast", as: "Acknowledged message", variant: "Success" },
    ],
    notes: ["Full table.", "Hides Owner.", "Cards, with Acknowledge as a full-width button."],
    a11y: "Announce new critical alerts assertively and others politely. Acknowledge names its alert, such as “Acknowledge bearing over temperature on P-204”.",
  },
  "Alert rule editor": {
    specs: [
      { use: "Text field", as: "Rule name", rules: "Required, up to 80 characters, unique in the plant.", box: [260, 142, 512, 40] },
      { use: "Select", as: "Condition", does: "Signal, comparison and value.", rules: "The value must be a number inside the sensor's range.", states: ["default", "focus", "error"], box: [260, 288, 512, 40] },
      { use: "Line chart", as: "Rule preview", variant: "Single", does: "Shows how often the rule would have fired in the last 7 days.", api: "POST /api/alert-rules/preview", states: ["default", "loading", "empty"], box: [808, 90, 442, 400] },
      { use: "Button", as: "Save rule", variant: "Primary", api: "PUT /api/alert-rules/{id}", to: "Alerts", box: [1158, 24, 92, 40] },
    ],
    a11y: "Severity is a radio group, not three buttons.",
  },
  "Telemetry explorer": { specs: [{ use: "Line chart", as: "Signal charts", variant: "Multi-signal", does: "One chart for each chosen signal, sharing a time axis.", api: "GET /api/telemetry" }] },
  "Work orders": { specs: [{ use: "Kanban column", does: "To do, In progress, Done.", api: "GET /api/work-orders" }, { use: "Button", as: "New work order", variant: "Primary", api: "POST /api/work-orders", rules: "Asset and title are required." }], notes: ["Three columns.", "Three narrower columns.", "One column at a time, with tabs."] },
  "User management": { specs: [{ use: "Data table", as: "User table", variant: "Comfortable", api: "GET /api/users" }, { use: "Button", as: "Invite user", variant: "Primary", does: "Sends an invite that works for 7 days.", api: "POST /api/invites" }] },
  Settings: { specs: [{ use: "Toggle", as: "Notification toggles", api: "PATCH /api/settings/notifications" }] },
};

type IA = [label: string, status: "PLANNED" | "IN_PROGRESS" | "DONE", screen: string | null, children?: IA[]];
const SITEMAP: IA[] = [
  ["Sign in", "DONE", "Login", [["Forgot password", "DONE", "Forgot password"]]],
  ["Dashboard", "DONE", "Dashboard", [["Notifications", "PLANNED", "Notifications centre"]]],
  ["Assets", "IN_PROGRESS", "Asset list", [["Asset detail", "DONE", "Asset detail", [["3D twin", "IN_PROGRESS", "Asset 3D viewer"], ["Maintenance history", "PLANNED", null]]]]],
  ["Monitoring", "IN_PROGRESS", null, [["Alerts", "DONE", "Alerts", [["Alert rule", "IN_PROGRESS", "Alert rule editor"]]], ["Telemetry", "IN_PROGRESS", "Telemetry explorer"]]],
  ["Work orders", "IN_PROGRESS", "Work orders"],
  ["Reports", "PLANNED", "Reports"],
  ["Settings", "IN_PROGRESS", "Settings", [["Users", "DONE", "User management"]]],
];

type FlowDef = { name: string; persona: string; goal: string; status: "DRAFT" | "IN_REVIEW" | "APPROVED"; stories: string[]; nodes: [key: string, kind: FlowNodeKind, label: string, x: number, y: number, screen?: string][]; edges: [string, string, string?][] };
const FLOWS: FlowDef[] = [
  {
    name: "Respond to a critical alert", persona: "Plant operator", goal: "See a critical alert, take ownership of it, and get maintenance started if it needs a repair.", status: "APPROVED",
    stories: ["to see new alerts at the top of a live list", "to acknowledge an alert from the list", "to create a work order from an alert"],
    nodes: [["s", "START", "Alert raised", 0, 80], ["alerts", "SCREEN", "", 200, 0, "Alerts"], ["ack", "ACTION", "Acknowledge the alert", 480, 65], ["asset", "SCREEN", "", 730, 0, "Asset detail"], ["d", "DECISION", "Does it need a repair?", 1010, 55], ["wo", "SCREEN", "Create work order", 1270, -110, "Work orders"], ["note", "ACTION", "Add a note and close the alert", 1290, 200], ["e", "END", "Alert handled", 1560, 80]],
    edges: [["s", "alerts"], ["alerts", "ack"], ["ack", "asset"], ["asset", "d"], ["d", "wo", "Yes"], ["d", "note", "No"], ["wo", "e"], ["note", "e"]],
  },
  {
    name: "Sign in", persona: "Any user", goal: "Get into the app with a password or company sign-on.", status: "APPROVED", stories: [],
    nodes: [["s", "START", "Opens TwinX", 0, 80], ["login", "SCREEN", "", 200, 0, "Login"], ["d", "DECISION", "Are the details right?", 480, 55], ["dash", "SCREEN", "", 760, -40, "Dashboard"], ["forgot", "SCREEN", "", 760, 200, "Forgot password"], ["e", "END", "Signed in", 1040, 40]],
    edges: [["s", "login"], ["login", "d"], ["d", "dash", "Yes"], ["d", "forgot", "Forgot it"], ["dash", "e"]],
  },
  {
    name: "Set up an alert rule", persona: "Reliability engineer", goal: "Get warned before an asset fails.", status: "IN_REVIEW", stories: ["unacknowledged critical alerts to escalate to me after 10 minutes"],
    nodes: [["s", "START", "Start", 0, 80], ["alerts", "SCREEN", "", 180, 0, "Alerts"], ["rule", "SCREEN", "", 460, 0, "Alert rule editor"], ["d", "DECISION", "Too many alerts in the preview?", 740, 55], ["save", "ACTION", "Save the rule", 1000, 65], ["e", "END", "Rule is live", 1250, 75]],
    edges: [["s", "alerts"], ["alerts", "rule", "Alert rules"], ["rule", "d"], ["d", "rule", "Yes, adjust"], ["d", "save", "No"], ["save", "e"]],
  },
  {
    name: "Find an asset and inspect it in 3D", persona: "Maintenance planner", goal: "Spot where on the asset the problem is.", status: "DRAFT", stories: ["to search assets by tag", "to see live sensor values on the 3D model"],
    nodes: [["s", "START", "Start", 0, 80], ["list", "SCREEN", "", 180, 0, "Asset list"], ["asset", "SCREEN", "", 460, 0, "Asset detail"], ["twin", "SCREEN", "", 740, 0, "Asset 3D viewer"]],
    edges: [["s", "list"], ["list", "asset", "Search by tag"], ["asset", "twin", "Open 3D view"]],
  },
];

async function preview(name: string) {
  const file = `${slug(name)}.webp`;
  let bytes: Buffer;
  try { bytes = readFileSync(join(process.cwd(), "prisma/seed/screens", file)); } catch { return null; }
  return {
    storageKey: `db:${randomUUID()}`, data: new Uint8Array(bytes), thumb: new Uint8Array(await sharp(bytes).resize({ width: 640 }).webp({ quality: 78 }).toBuffer()),
    fileName: file, mimeType: "image/webp", sizeBytes: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), width: 1280, height: 800,
  };
}

export async function seedUxModule(prisma: PrismaClient) {
  const twx = await prisma.project.findFirst({ where: { key: "TWX" }, orderBy: { createdAt: "asc" } });
  const ux = await prisma.user.findUnique({ where: { email: "ux@twinx.dev" } });
  const po = await prisma.user.findUnique({ where: { email: "po@twinx.dev" } });
  if (!twx || !ux || !po) return;
  const P = twx.id;
  const existing = (await prisma.component.count({ where: { projectId: P } })) + (await prisma.userFlow.count({ where: { projectId: P } })) + (await prisma.iANode.count({ where: { projectId: P } }));
  if (existing) return;
  console.log("Adding UX module demo data to TWX…");

  const screens = await prisma.screen.findMany({ where: { projectId: P }, include: { _count: { select: { versions: true, components: true } } } });
  const byName = new Map(screens.map((s) => [s.name, s]));
  const plant = await prisma.screen.findFirst({ where: { name: "Plant overview", project: { key: "ASM", organizationId: twx.organizationId }, versions: { none: {} } } });
  const images = new Map(await Promise.all([...screens, ...(plant ? [plant] : [])].map(async (s) => [s.id, await preview(s.name)] as const)));

  // All or nothing, so a failed deploy can't leave half a demo that then never gets completed.
  await prisma.$transaction(async (tx) => {
    const lib = new Map<string, string>();
    for (const [name, category, variants, states, usageNotes, props] of LIBRARY) {
      const c = await tx.component.create({ data: { projectId: P, name, category, variants, states, usageNotes, props: props.map(([n, type, def]) => ({ name: n, type, default: def })) } });
      lib.set(name, c.id);
    }

    for (const s of screens) {
      const def = SCREENS[s.name];
      const editable = s._count.components === 0;
      const reviewed = s.designStatus === "APPROVED" || s.designStatus === "HANDED_OFF";
      if (def && editable) {
        let spot = 0;
        for (const [order, c] of def.specs.entries()) {
          const row = await tx.screenComponent.create({ data: {
            projectId: P, screenId: s.id, componentId: lib.get(c.use)!, instanceName: c.as ?? null, variant: c.variant ?? null, states: c.states ?? ["default"], functionality: c.does ?? null,
            validationRules: c.rules ?? null, dataBinding: c.api ?? null, interactions: c.acts ?? null, targetScreenId: c.to ? byName.get(c.to)?.id ?? null : null, order,
          } });
          if (c.box) {
            const [x, y, w, h] = c.box;
            await tx.hotspot.create({ data: { screenId: s.id, screenComponentId: row.id, x: (x / 1280) * 100, y: (y / 800) * 100, w: (w / 1280) * 100, h: (h / 800) * 100, note: c.note ?? null, order: ++spot } });
          }
        }
        await tx.screen.update({ where: { id: s.id }, data: {
          ...(def.notes && !s.responsiveNotes && { responsiveNotes: { desktop: def.notes[0], tablet: def.notes[1], mobile: def.notes[2] } }), ...(def.a11y && !s.a11yNotes && { a11yNotes: def.a11y }),
        } });
      }
      const image = images.get(s.id);
      if (image && !s._count.versions) {
        const snapshot = reviewed && def ? {
          figmaUrl: s.figmaUrl, a11yNotes: def.a11y ?? null, responsiveNotes: def.notes ? { desktop: def.notes[0], tablet: def.notes[1], mobile: def.notes[2] } : null,
          components: def.specs.map((c) => ({ name: c.as ?? c.use, type: LIBRARY.find((l) => l[0] === c.use)![1], variant: c.variant ?? null, states: c.states ?? ["default"], functionality: c.does ?? null, validationRules: c.rules ?? null, dataBinding: c.api ?? null, interactions: c.acts ?? null, target: c.to ?? null })),
        } satisfies Prisma.InputJsonObject : undefined;
        await tx.screenVersion.create({ data: { ...image, snapshot, projectId: P, screenId: s.id, version: s.version, createdById: s.designerId ?? ux.id, createdAt: ago(12) } });
      }
    }
    const plantImage = plant && images.get(plant.id);
    if (plant && plantImage) await tx.screenVersion.create({ data: { ...plantImage, projectId: plant.projectId, screenId: plant.id, version: plant.version, createdById: plant.designerId ?? ux.id, createdAt: ago(4) } });

    const plantTree = async (items: IA[], parentId: string | null) => {
      for (const [order, [label, status, screen, children]] of items.entries()) {
        const n = await tx.iANode.create({ data: { projectId: P, parentId, label, status, order, screenId: screen ? byName.get(screen)?.id ?? null : null } });
        if (children) await plantTree(children, n.id);
      }
    };
    await plantTree(SITEMAP, null);

    for (const [i, f] of FLOWS.entries()) {
      const stories = await tx.userStory.findMany({ where: { projectId: P, iWant: { in: f.stories } }, select: { id: true } });
      const flow = await tx.userFlow.create({ data: { projectId: P, code: `TWX-FLOW-${String(i + 1).padStart(3, "0")}`, name: f.name, persona: f.persona, description: f.goal, status: f.status, ownerId: ux.id, stories: { connect: stories }, createdAt: ago(14 - i) } });
      const ids = new Map(f.nodes.map(([key]) => [key, randomUUID()]));
      await tx.flowNode.createMany({ data: f.nodes.map(([key, kind, label, x, y, screen]) => ({ id: ids.get(key)!, flowId: flow.id, kind, label, x, y, screenId: screen ? byName.get(screen)?.id ?? null : null })) });
      await tx.flowEdge.createMany({ data: f.edges.map(([a, b, label]) => ({ flowId: flow.id, sourceId: ids.get(a)!, targetId: ids.get(b)!, label: label ?? null })) });
    }
    await tx.idCounter.upsert({ where: { projectId_prefix: { projectId: P, prefix: "FLOW" } }, create: { projectId: P, prefix: "FLOW", value: FLOWS.length }, update: { value: FLOWS.length } });

    const editor = byName.get("Alert rule editor");
    if (editor) await tx.comment.create({ data: { projectId: P, entityType: "SCREEN", entityId: editor.id, authorId: po.id, body: "Can the preview also show which assets would have alerted?", mentions: [], createdAt: ago(1) } });
  }, { timeout: 120_000, maxWait: 20_000 });
  console.log(`Added ${LIBRARY.length} components, ${FLOWS.length} flows, a sitemap and ${[...images.values()].filter(Boolean).length} screen previews.`);
}
