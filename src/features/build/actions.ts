"use server";

import { z } from "zod";
import type { Prisma, Screen } from "@prisma/client";
import { prisma } from "@/server/db";
import { AccessError, requireAccess, type ProjectContext } from "@/server/rbac/access";
import { atLeast } from "@/server/rbac/modules";
import { audit, diff } from "@/server/audit";
import { assertProjectPerson } from "@/server/members";
import { notifyUser } from "@/server/notify";
import { fail, refreshModules, type Result } from "@/server/action";
import { fetchPr, githubToken } from "@/server/github";
import { replaceLinks } from "@/server/links";
import { STATUS } from "@/lib/status";
import { BUILD_STATUSES, CHECKLIST, CHECKLIST_KEYS, checklistPercent, isHttpUrl, moveBuild, parsePrUrl, type Checklist, type ChecklistKey } from "./rules";

const text = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null);
const date = z.union([z.null(), z.coerce.date()]);
const patchIn = z.object({
  buildStatus: z.enum(BUILD_STATUSES),
  buildPercent: z.number("Enter a number from 0 to 100").int().min(0, "Enter a number from 0 to 100").max(100, "Enter a number from 0 to 100"),
  developerId: z.string().nullable(),
  sprintId: z.string().nullable(),
  storyPoints: z.number().int().min(0).max(100, "Story points go up to 100").nullable(),
  startDate: date,
  dueDate: date,
  blockers: text(1000),
  branch: text(200),
  prUrl: text(500).refine((v) => !v || !!parsePrUrl(v), "Paste a GitHub pull request link, like https://github.com/owner/repo/pull/12"),
  stagingUrl: text(1000).refine((v) => !v || isHttpUrl(v), "Paste a full link, starting with https://"),
}).partial();

const hrefOf = (ctx: ProjectContext, id: string) => `/p/${ctx.project.key}/frontend?open=${id}`;
const log = (ctx: ProjectContext, id: string, summary: string, extra: { before?: unknown; after?: unknown } = {}) =>
  audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Screen", entityId: id, summary, ...extra });
const load = (ctx: ProjectContext, id: string) => prisma.screen.findFirst({ where: { id, projectId: ctx.project.id } }).then((s) => { if (!s) throw new Error("That screen isn't in this project."); return s; });

async function applyPatch(ctx: ProjectContext, before: Screen, d: z.output<typeof patchIn>) {
  const { buildStatus, ...fields } = d;
  if (d.developerId) await assertProjectPerson(ctx.project, d.developerId, "developer");
  if (d.sprintId && !(await prisma.sprint.count({ where: { id: d.sprintId, projectId: ctx.project.id } }))) throw new Error("That sprint isn't in this project.");
  // Rules look at the record as it will be, so a blocker can be cleared in the same save that finishes the screen.
  const next = { ...before, ...fields };
  if (next.startDate && next.dueDate && next.dueDate < next.startDate) throw new Error("The due date is before the start date.");
  const data: Prisma.ScreenUncheckedUpdateManyInput = { ...fields };
  if (buildStatus && buildStatus !== before.buildStatus) Object.assign(data, moveBuild({ ...next, checklist: before.checklist as Checklist | null }, buildStatus));
  else if (before.buildStatus === "DONE") {
    if (d.buildPercent !== undefined && d.buildPercent !== 100) throw new Error(`${before.code} is done. Move it back a step to change its progress.`);
    if (d.blockers) throw new Error(`${before.code} is done. Move it back a step to add a blocker.`);
  }
  if (d.prUrl !== undefined && d.prUrl !== before.prUrl) Object.assign(data, { prStatus: null, prCheckedAt: null });
  const { count } = await prisma.screen.updateMany({ where: { id: before.id, buildStatus: before.buildStatus }, data });
  if (!count) throw new Error(`Someone else just moved ${before.code}. Refresh and try again.`);
  const after = await prisma.screen.findUniqueOrThrow({ where: { id: before.id } });
  const label = `${after.code} · ${after.name}`;
  const moved = after.buildStatus !== before.buildStatus;
  await log(ctx, after.id, moved ? `moved ${label} to ${STATUS[after.buildStatus].label}` : `updated the build of ${label}`, diff(before as never, after as never));
  const href = hrefOf(ctx, after.id);
  if (after.developerId !== before.developerId) await notifyUser(after.developerId, ctx.project.id, { kind: "ASSIGNED", title: `You're building ${label}`, href }, ctx.user.id);
  if (moved && after.buildStatus === "QA") await notifyUser(after.designerId, ctx.project.id, { kind: "STATUS_CHANGED", title: `${label} is ready for design QA`, href: `/p/${ctx.project.key}/frontend/${after.code}` }, ctx.user.id);
  return after;
}

export async function updateBuild(projectKey: string, id: string, patch: z.input<typeof patchIn>): Promise<Result<{ prError?: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "FRONTEND", "EDIT");
    const before = await load(ctx, id);
    const after = await applyPatch(ctx, before, patchIn.parse(patch));
    // A new PR link is worth saving even when GitHub can't be read right now.
    const prError = after.prUrl && after.prUrl !== before.prUrl ? await syncPr(after, await githubToken(ctx.project)).then(() => undefined, (e: Error) => e.message) : undefined;
    refreshModules(ctx.project.key, "frontend", "ux");
    return { ok: true, data: { prError } };
  } catch (e) { return fail(e); }
}

export async function bulkBuild(projectKey: string, ids: string[], patch: { developerId: string } | { buildStatus: (typeof BUILD_STATUSES)[number] } | { sprintId: string | null }): Promise<Result<{ done: number; skipped: string[] }>> {
  try {
    const ctx = await requireAccess(projectKey, "FRONTEND", "EDIT");
    const d = patchIn.pick({ developerId: true, buildStatus: true, sprintId: true }).parse(patch);
    const screens = await prisma.screen.findMany({ where: { projectId: ctx.project.id, id: { in: ids } } });
    let done = 0;
    const skipped: string[] = [];
    for (const s of screens) {
      try { await applyPatch(ctx, s, d); done++; } catch (e) { skipped.push(e instanceof Error ? e.message : s.code); }
    }
    refreshModules(ctx.project.key, "frontend", "ux");
    return { ok: true, data: { done, skipped } };
  } catch (e) { return fail(e); }
}

/** Developers tick the checklist. Design QA can also be passed by whoever edits designs, since it's the designer's call. */
export async function setChecklistItem(projectKey: string, id: string, key: ChecklistKey, on: boolean): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "FRONTEND", "VIEW");
    if (ctx.project.archivedAt) throw new AccessError("This project is archived.");
    z.enum(CHECKLIST_KEYS).parse(key);
    if (!atLeast(ctx.access.FRONTEND, "EDIT") && !(key === "designQa" && atLeast(ctx.access.UX, "EDIT"))) throw new AccessError();
    const s = await prisma.$transaction(async (tx) => {
      // Lock the row: the checklist is one JSON value, so two people ticking at once would lose a tick.
      await tx.$queryRaw`SELECT id FROM "Screen" WHERE id = ${id} FOR UPDATE`;
      const cur = await tx.screen.findFirst({ where: { id, projectId: ctx.project.id } });
      if (!cur) throw new Error("That screen isn't in this project.");
      if (cur.buildStatus === "DONE" && !on) throw new Error(`${cur.code} is done. Move it back a step first.`);
      const checklist = { ...((cur.checklist ?? {}) as Checklist), [key]: !!on };
      return tx.screen.update({ where: { id }, data: { checklist, ...(cur.buildStatus !== "DONE" && { buildPercent: checklistPercent(checklist) }) } });
    });
    const label = CHECKLIST.find(([k]) => k === key)![1];
    await log(ctx, id, `${on ? "ticked" : "unticked"} “${label}” on ${s.code} · ${s.name}`, { before: { [key]: !on }, after: { [key]: !!on } });
    if (key === "designQa" && on) await notifyUser(s.developerId, ctx.project.id, { kind: "STATUS_CHANGED", title: `Design QA passed on ${s.code} · ${s.name}`, href: hrefOf(ctx, id) }, ctx.user.id);
    refreshModules(ctx.project.key, "frontend");
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function setScreenApis(projectKey: string, id: string, apiIds: string[]): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "FRONTEND", "EDIT");
    if (!atLeast(ctx.access.BACKEND, "VIEW")) throw new AccessError();
    const s = await load(ctx, id);
    const n = await replaceLinks(ctx.project.id, { type: "SCREEN", id }, "API", apiIds);
    await log(ctx, id, `linked ${n} API${n === 1 ? "" : "s"} to ${s.code}`);
    refreshModules(ctx.project.key, "frontend", "backend");
    return { ok: true };
  } catch (e) { return fail(e); }
}

async function syncPr(s: Pick<Screen, "id" | "prUrl" | "branch">, token: string | null) {
  try {
    const pr = await fetchPr(s.prUrl!, token);
    // Only if the link hasn't been changed while GitHub was answering.
    await prisma.screen.updateMany({ where: { id: s.id, prUrl: s.prUrl }, data: { prStatus: pr.status, prCheckedAt: new Date(), ...(!s.branch && pr.branch && { branch: pr.branch }) } });
  } catch (e) {
    // Remember the attempt so automatic refreshes back off; the last known status stays.
    await prisma.screen.updateMany({ where: { id: s.id, prUrl: s.prUrl }, data: { prCheckedAt: new Date() } });
    throw e;
  }
}

/** Reads PR states from GitHub. `auto` (on page load) only looks at unfinished PRs not checked in the last 10 minutes. */
export async function refreshPrs(projectKey: string, auto = false): Promise<Result<{ checked: number; errors: string[] }>> {
  try {
    const ctx = await requireAccess(projectKey, "FRONTEND", "VIEW");
    if (ctx.project.archivedAt) return { ok: true, data: { checked: 0, errors: [] } };
    const stale = new Date(Date.now() - 10 * 60_000);
    const rows = await prisma.screen.findMany({
      where: { projectId: ctx.project.id, prUrl: { not: null }, ...(auto && { AND: [{ OR: [{ prStatus: null }, { prStatus: { in: ["OPEN", "DRAFT"] } }] }, { OR: [{ prCheckedAt: null }, { prCheckedAt: { lt: stale } }] }] }) },
      select: { id: true, prUrl: true, branch: true }, orderBy: { prCheckedAt: { sort: "asc", nulls: "first" } }, take: 40,
    });
    const token = rows.length ? await githubToken(ctx.project) : null;
    const errors: string[] = [];
    for (let i = 0; i < rows.length; i += 8)
      await Promise.all(rows.slice(i, i + 8).map((r) => syncPr(r, token).catch((e: Error) => errors.push(e.message))));
    if (rows.length) refreshModules(ctx.project.key, "frontend");
    return { ok: true, data: { checked: rows.length - errors.length, errors: [...new Set(errors)] } };
  } catch (e) { return fail(e); }
}
