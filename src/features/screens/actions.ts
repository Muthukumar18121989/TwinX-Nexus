"use server";

import { z } from "zod";
import type { EntityType, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAccess, type ProjectContext } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { nextCode } from "@/server/codes";
import { assertProjectPerson } from "@/server/members";
import { notifyUser } from "@/server/notify";
import { fail, refreshUx, type Result } from "@/server/action";
import { isFigmaUrl } from "@/lib/figma";
import { COMPONENT_STATES } from "./labels";
import { editableScreen, transitionScreen, type ScreenTransition } from "./service";

const optText = (max: number) => z.string().trim().max(max).nullable().optional();
const screenIn = z.object({
  name: z.string().trim().min(2, "Give the screen a name").max(120),
  module: optText(60),
  route: optText(200),
  designerId: z.string().nullable().optional(),
  figmaUrl: optText(1000).refine((v) => !v || isFigmaUrl(v), "Paste a link to a Figma file, prototype or board (https://www.figma.com/…)"),
  a11yNotes: optText(5000),
  responsiveNotes: z.object({ desktop: z.string().max(3000), tablet: z.string().max(3000), mobile: z.string().max(3000) }).partial().optional(),
});
/** Part of the reviewed design, so locked with it. Name, module, route and designer stay editable. */
const DESIGN_FIELDS = ["figmaUrl", "a11yNotes", "responsiveNotes"] as const;

const log = (ctx: ProjectContext, id: string, summary: string, extra: { action?: "CREATE" | "UPDATE" | "DELETE"; before?: unknown; after?: unknown } = {}) =>
  audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Screen", entityId: id, summary, ...extra });

export async function createScreen(projectKey: string, input: z.input<typeof screenIn>): Promise<Result<{ id: string; code: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const d = screenIn.parse(input);
    const designerId = d.designerId === undefined ? ctx.user.id : d.designerId;
    await assertProjectPerson(ctx.project, designerId, "designer");
    const s = await prisma.$transaction(async (tx) => {
      const code = await nextCode(ctx.project.id, ctx.project.key, "SCR", tx);
      return tx.screen.create({ data: { projectId: ctx.project.id, code, name: d.name, module: d.module || null, route: d.route || null, figmaUrl: d.figmaUrl || null, designerId } });
    });
    await log(ctx, s.id, `added screen ${s.code} · ${s.name}`, { action: "CREATE", after: { name: s.name, module: s.module, route: s.route } });
    await notifyUser(designerId, ctx.project.id, { kind: "ASSIGNED", title: `You're designing ${s.code} · ${s.name}`, href: `/p/${ctx.project.key}/ux/screens/${s.code}` }, ctx.user.id);
    refreshUx(ctx.project.key);
    return { ok: true, data: { id: s.id, code: s.code } };
  } catch (e) { return fail(e); }
}

export async function updateScreen(projectKey: string, id: string, patch: Partial<z.input<typeof screenIn>>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const d = screenIn.partial().parse(patch);
    const before = DESIGN_FIELDS.some((k) => d[k] !== undefined)
      ? await editableScreen(ctx, { id })
      : await prisma.screen.findFirstOrThrow({ where: { id, projectId: ctx.project.id } });
    if (d.designerId !== undefined) await assertProjectPerson(ctx.project, d.designerId, "designer");
    const after = await prisma.screen.update({
      where: { id },
      data: {
        ...(d.name !== undefined && { name: d.name }), ...(d.module !== undefined && { module: d.module || null }), ...(d.route !== undefined && { route: d.route || null }),
        ...(d.designerId !== undefined && { designerId: d.designerId || null }), ...(d.figmaUrl !== undefined && { figmaUrl: d.figmaUrl || null }),
        ...(d.a11yNotes !== undefined && { a11yNotes: d.a11yNotes || null }), ...(d.responsiveNotes !== undefined && { responsiveNotes: d.responsiveNotes }),
      },
    });
    await log(ctx, id, `updated ${after.code} · ${after.name}`, diff(before as never, after as never));
    if (after.designerId !== before.designerId)
      await notifyUser(after.designerId, ctx.project.id, { kind: "ASSIGNED", title: `You're designing ${after.code} · ${after.name}`, href: `/p/${ctx.project.key}/ux/screens/${after.code}` }, ctx.user.id);
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function changeScreenState(projectKey: string, id: string, action: ScreenTransition, comment?: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", action === "approve" || action === "changes" ? "APPROVE" : "EDIT");
    await transitionScreen(ctx, id, action, comment);
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

async function removeScreen(ctx: ProjectContext, id: string) {
  const s = await editableScreen(ctx, { id });
  if (s.buildStatus !== "NOT_STARTED") throw new Error(`${s.code} is already being built, so it can't be deleted.`);
  if (await prisma.defect.count({ where: { projectId: ctx.project.id, screenId: id } })) throw new Error(`${s.code} has bugs linked to it, so it can't be deleted.`);
  const p = ctx.project.id;
  await prisma.$transaction([
    prisma.entityLink.deleteMany({ where: { projectId: p, OR: [{ fromType: "SCREEN", fromId: id }, { toType: "SCREEN", toId: id }] } }),
    prisma.comment.deleteMany({ where: { projectId: p, entityType: "SCREEN", entityId: id } }),
    prisma.approval.deleteMany({ where: { projectId: p, entityType: "SCREEN", entityId: id } }),
    prisma.flowNode.updateMany({ where: { screenId: id, flow: { projectId: p } }, data: { screenId: null } }),
    prisma.screenComponent.updateMany({ where: { projectId: p, targetScreenId: id }, data: { targetScreenId: null } }),
    prisma.screen.delete({ where: { id } }),
  ]);
  await log(ctx, id, `deleted ${s.code} · ${s.name}`, { action: "DELETE", before: { name: s.name, route: s.route, designStatus: s.designStatus } });
}

export async function bulkScreens(projectKey: string, ids: string[], op: { kind: "submit" } | { kind: "designer"; designerId: string } | { kind: "delete" }): Promise<Result<{ done: number; skipped: string[] }>> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    if (op.kind === "designer") await assertProjectPerson(ctx.project, op.designerId, "designer");
    const screens = await prisma.screen.findMany({ where: { projectId: ctx.project.id, id: { in: ids } }, select: { id: true, code: true, name: true, designerId: true } });
    let done = 0;
    const skipped: string[] = [];
    for (const s of screens) {
      try {
        if (op.kind === "submit") await transitionScreen(ctx, s.id, "submit");
        else if (op.kind === "delete") await removeScreen(ctx, s.id);
        else {
          await prisma.screen.update({ where: { id: s.id }, data: { designerId: op.designerId } });
          await log(ctx, s.id, `reassigned ${s.code}`, { before: { designerId: s.designerId }, after: { designerId: op.designerId } });
        }
        done++;
      } catch (e) {
        skipped.push(e instanceof Error ? e.message : s.code);
      }
    }
    refreshUx(ctx.project.key);
    return { ok: true, data: { done, skipped } };
  } catch (e) { return fail(e); }
}

/** Links are stored from the requirement's side, the same rows the requirement's traceability panel uses. */
export async function setScreenRequirements(projectKey: string, id: string, requirementIds: string[]): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    if (ctx.access.REQUIREMENTS === "NONE") throw new Error("You don't have access to requirements.");
    const p = ctx.project.id;
    const s = await prisma.screen.findFirstOrThrow({ where: { id, projectId: p }, select: { code: true } });
    const unique = [...new Set(requirementIds)];
    if ((await prisma.requirement.count({ where: { projectId: p, id: { in: unique } } })) !== unique.length) throw new Error("Some of those requirements aren't in this project.");
    const REQ = "REQUIREMENT" as EntityType, SCR = "SCREEN" as EntityType;
    await prisma.$transaction([
      prisma.entityLink.deleteMany({ where: { projectId: p, OR: [{ fromType: REQ, toType: SCR, toId: id }, { fromType: SCR, fromId: id, toType: REQ }] } }),
      prisma.entityLink.createMany({ data: unique.map((fromId) => ({ projectId: p, fromType: REQ, fromId, toType: SCR, toId: id })) }),
    ]);
    await log(ctx, id, `linked ${unique.length} requirement${unique.length === 1 ? "" : "s"} to ${s.code}`);
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ── Components on a screen ──

const specIn = z.object({
  instanceName: optText(120),
  variant: optText(80),
  states: z.array(z.enum(COMPONENT_STATES)).max(COMPONENT_STATES.length).optional(),
  functionality: optText(3000),
  validationRules: optText(3000),
  dataBinding: optText(3000),
  interactions: optText(3000),
  targetScreenId: z.string().nullable().optional(),
});

export async function addScreenComponent(projectKey: string, screenId: string, pick: { componentId: string } | { newName: string; type: string }): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const s = await editableScreen(ctx, { id: screenId });
    const p = ctx.project.id;
    let comp: { id: string; name: string; states: string[]; variants: string[] };
    if ("componentId" in pick) {
      comp = await prisma.component.findFirstOrThrow({ where: { id: pick.componentId, projectId: p } });
    } else {
      const name = z.string().trim().min(2, "Name the component").max(80).parse(pick.newName);
      comp = (await prisma.component.findFirst({ where: { projectId: p, name: { equals: name, mode: "insensitive" } } }))
        ?? (await prisma.component.create({ data: { projectId: p, name, category: z.string().trim().max(40).parse(pick.type) || null, states: ["default"] } }));
    }
    const last = await prisma.screenComponent.aggregate({ where: { screenId }, _max: { order: true } });
    const row = await prisma.screenComponent.create({
      data: { projectId: p, screenId, componentId: comp.id, order: (last._max.order ?? -1) + 1, variant: comp.variants[0] ?? null, states: comp.states.length ? comp.states : ["default"] },
    });
    await log(ctx, screenId, `added ${comp.name} to ${s.code}`);
    refreshUx(ctx.project.key);
    return { ok: true, data: { id: row.id } };
  } catch (e) { return fail(e); }
}

const ownComponent = async (ctx: ProjectContext, id: string) => {
  const c = await prisma.screenComponent.findFirstOrThrow({ where: { id, projectId: ctx.project.id }, include: { component: { select: { name: true } } } });
  return { c, screen: await editableScreen(ctx, { id: c.screenId }) };
};

export async function updateScreenComponent(projectKey: string, id: string, patch: z.input<typeof specIn>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const d = specIn.parse(patch);
    const { c, screen } = await ownComponent(ctx, id);
    if (d.targetScreenId && !(await prisma.screen.count({ where: { id: d.targetScreenId, projectId: ctx.project.id } }))) throw new Error("That target screen isn't in this project.");
    const blank = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === "" ? null : v])) as Prisma.ScreenComponentUncheckedUpdateInput;
    const after = await prisma.screenComponent.update({ where: { id }, data: blank });
    const { component, ...before } = c;
    await log(ctx, screen.id, `updated ${after.instanceName || component.name} on ${screen.code}`, diff(before, after));
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function removeScreenComponent(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const { c, screen } = await ownComponent(ctx, id);
    await prisma.screenComponent.delete({ where: { id } });
    await log(ctx, screen.id, `removed ${c.instanceName || c.component.name} from ${screen.code}`);
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function moveScreenComponent(projectKey: string, id: string, dir: -1 | 1): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const { screen } = await ownComponent(ctx, id);
    const all = (await prisma.screenComponent.findMany({ where: { screenId: screen.id }, orderBy: [{ order: "asc" }, { id: "asc" }], select: { id: true } })).map((x) => x.id);
    const i = all.indexOf(id), j = i + (dir < 0 ? -1 : 1);
    if (j < 0 || j >= all.length) return { ok: true };
    [all[i], all[j]] = [all[j], all[i]];
    await prisma.$transaction(all.map((cid, order) => prisma.screenComponent.update({ where: { id: cid }, data: { order } })));
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ── Hotspots (percent of the image, so they survive resizing) ──

const pct = z.number().min(0).max(100);
const boxIn = z.object({ x: pct, y: pct, w: z.number().min(0.5).max(100), h: z.number().min(0.5).max(100) });
const hotspotMeta = z.object({ screenComponentId: z.string().nullable().optional(), note: optText(1000) });

async function checkHotspotComponent(screenId: string, componentId?: string | null) {
  if (componentId && !(await prisma.screenComponent.count({ where: { id: componentId, screenId } }))) throw new Error("That component isn't on this screen.");
}

export async function createHotspot(projectKey: string, screenId: string, box: z.input<typeof boxIn>, meta: z.input<typeof hotspotMeta> = {}): Promise<Result<{ id: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const b = boxIn.parse(box), m = hotspotMeta.parse(meta);
    const s = await editableScreen(ctx, { id: screenId });
    await checkHotspotComponent(screenId, m.screenComponentId);
    const last = await prisma.hotspot.aggregate({ where: { screenId }, _max: { order: true } });
    const h = await prisma.hotspot.create({ data: { screenId, x: b.x, y: b.y, w: Math.min(b.w, 100 - b.x), h: Math.min(b.h, 100 - b.y), screenComponentId: m.screenComponentId ?? null, note: m.note || null, order: (last._max.order ?? 0) + 1 } });
    await log(ctx, screenId, `added an annotation to ${s.code}`);
    refreshUx(ctx.project.key);
    return { ok: true, data: { id: h.id } };
  } catch (e) { return fail(e); }
}

export async function updateHotspot(projectKey: string, id: string, meta: z.input<typeof hotspotMeta>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const m = hotspotMeta.parse(meta);
    const s = await editableScreen(ctx, { hotspots: { some: { id } } });
    await checkHotspotComponent(s.id, m.screenComponentId);
    await prisma.hotspot.update({ where: { id }, data: { ...(m.screenComponentId !== undefined && { screenComponentId: m.screenComponentId }), ...(m.note !== undefined && { note: m.note || null }) } });
    await log(ctx, s.id, `updated an annotation on ${s.code}`);
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function deleteHotspot(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "UX", "EDIT");
    const s = await editableScreen(ctx, { hotspots: { some: { id } } });
    await prisma.hotspot.delete({ where: { id } });
    await log(ctx, s.id, `removed an annotation from ${s.code}`);
    refreshUx(ctx.project.key);
    return { ok: true };
  } catch (e) { return fail(e); }
}
