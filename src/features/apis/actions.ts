"use server";

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { AccessError, requireAccess, type ProjectContext } from "@/server/rbac/access";
import { atLeast } from "@/server/rbac/modules";
import { audit, diff } from "@/server/audit";
import { nextCode } from "@/server/codes";
import { cleanupRecord, replaceLinks } from "@/server/links";
import { assertProjectPerson } from "@/server/members";
import { notifyUser } from "@/server/notify";
import { fail, refreshModules, type Result } from "@/server/action";
import { BUILD_STATUSES } from "@/features/build/rules";
import { STATUS } from "@/lib/status";
import { ENVIRONMENTS, METHODS, TEST_RESULTS } from "./labels";
import { pathKey, sameJson } from "./openapi";
import { contractReset, transitionContract, type ContractTransition } from "./service";

const jsonText = (what: string) => z.string().max(200_000, `The ${what} is too long.`).transform((v, c) => {
  if (!v.trim()) return null;
  try { return JSON.parse(v) as Prisma.InputJsonValue | null; } catch { c.addIssue({ code: "custom", message: `The ${what} isn't valid JSON.` }); return z.NEVER; }
});
const apiIn = z.object({
  method: z.enum(METHODS),
  path: z.string().trim().max(300).regex(/^\/\S*$/, "The endpoint starts with / and has no spaces, like /api/assets/{id}"),
  description: z.string().trim().max(1000).nullable().transform((v) => v || null),
  requestSchema: jsonText("request schema"),
  responseSchema: jsonText("response schema"),
  ownerId: z.string().nullable(),
  status: z.enum(BUILD_STATUSES),
  testStatus: z.enum(TEST_RESULTS),
  environments: z.array(z.enum(ENVIRONMENTS)).transform((v) => ENVIRONMENTS.filter((e) => v.includes(e))),
  sprintId: z.string().nullable(),
  serviceId: z.string().nullable(),
});
const patchIn = apiIn.partial();
type Patch = z.output<typeof patchIn>;

const log = (ctx: ProjectContext, id: string, summary: string, extra: { action?: "CREATE" | "DELETE"; before?: unknown; after?: unknown } = {}) =>
  audit({ actorId: ctx.user.id, projectId: ctx.project.id, action: "UPDATE", entityType: "Api", entityId: id, summary, ...extra });
const load = async (ctx: ProjectContext, id: string) => {
  const a = await prisma.api.findFirst({ where: { id, projectId: ctx.project.id } });
  if (!a) throw new Error("That API isn't in this project.");
  return a;
};
const refresh = (ctx: ProjectContext) => refreshModules(ctx.project.key, "backend", "frontend", "architecture");

async function checkRefs(ctx: ProjectContext, d: Patch) {
  const projectId = ctx.project.id;
  if (d.ownerId) await assertProjectPerson(ctx.project, d.ownerId);
  if (d.sprintId && !(await prisma.sprint.count({ where: { id: d.sprintId, projectId } }))) throw new Error("That sprint isn't in this project.");
  if (d.serviceId && !(await prisma.service.count({ where: { id: d.serviceId, projectId } }))) throw new Error("That service isn't in this project.");
}
async function checkUnique(ctx: ProjectContext, method: string, path: string, exceptId?: string) {
  const key = pathKey(method, path);
  const clash = (await prisma.api.findMany({ where: { projectId: ctx.project.id, method: method as never, NOT: { id: exceptId ?? "" } }, select: { code: true, method: true, path: true } })).find((a) => pathKey(a.method, a.path) === key);
  if (clash) throw new Error(`${clash.code} already tracks ${clash.method} ${clash.path}.`);
}
const dbJson = (v: Prisma.InputJsonValue | null) => (v === null ? Prisma.DbNull : v);
const toData = ({ requestSchema, responseSchema, ...d }: Patch) => ({ ...d, ...(requestSchema !== undefined && { requestSchema: dbJson(requestSchema) }), ...(responseSchema !== undefined && { responseSchema: dbJson(responseSchema) }) });

export async function createApi(projectKey: string, input: z.input<typeof patchIn>): Promise<Result<{ id: string; code: string }>> {
  try {
    const ctx = await requireAccess(projectKey, "BACKEND", "EDIT");
    const d = patchIn.required({ method: true, path: true }).parse(input);
    await checkRefs(ctx, d);
    await checkUnique(ctx, d.method, d.path);
    const a = await prisma.$transaction(async (tx) => tx.api.create({ data: { ownerId: ctx.user.id, ...toData(d), method: d.method, path: d.path, projectId: ctx.project.id, code: await nextCode(ctx.project.id, ctx.project.key, "API", tx) } }));
    await log(ctx, a.id, `added ${a.code} · ${a.method} ${a.path}`, { action: "CREATE", after: { method: a.method, path: a.path } });
    await notifyUser(a.ownerId, ctx.project.id, { kind: "ASSIGNED", title: `You own ${a.code} · ${a.method} ${a.path}`, href: `/p/${ctx.project.key}/backend?open=${a.id}` }, ctx.user.id);
    refresh(ctx);
    return { ok: true, data: { id: a.id, code: a.code } };
  } catch (e) { return fail(e); }
}

async function applyPatch(ctx: ProjectContext, id: string, d: Patch) {
  const before = await load(ctx, id);
  await checkRefs(ctx, d);
  const method = d.method ?? before.method, path = d.path ?? before.path;
  if (method !== before.method || path !== before.path) await checkUnique(ctx, method, path, id);
  const contractChanged = method !== before.method || path !== before.path ||
    (d.requestSchema !== undefined && !sameJson(d.requestSchema, before.requestSchema)) || (d.responseSchema !== undefined && !sameJson(d.responseSchema, before.responseSchema));
  const { count } = await prisma.api.updateMany({ where: { id, updatedAt: before.updatedAt }, data: { ...toData(d), ...(contractChanged && contractReset(before.contractStatus)) } });
  if (!count) throw new Error(`Someone else just changed ${before.code}. Refresh and try again.`);
  const after = await load(ctx, id);
  const label = `${after.code} · ${after.method} ${after.path}`;
  await log(ctx, id, after.status !== before.status ? `moved ${label} to ${STATUS[after.status].label}` : `updated ${label}`, diff(before as never, after as never));
  if (after.ownerId !== before.ownerId) await notifyUser(after.ownerId, ctx.project.id, { kind: "ASSIGNED", title: `You own ${label}`, href: `/p/${ctx.project.key}/backend?open=${id}` }, ctx.user.id);
}

export async function updateApi(projectKey: string, id: string, patch: z.input<typeof patchIn>): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "BACKEND", "EDIT");
    await applyPatch(ctx, id, patchIn.parse(patch));
    refresh(ctx);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function bulkApis(projectKey: string, ids: string[], op: { kind: "update"; patch: { ownerId?: string; status?: (typeof BUILD_STATUSES)[number] } } | { kind: "submit" } | { kind: "delete" }): Promise<Result<{ done: number; skipped: string[] }>> {
  try {
    const ctx = await requireAccess(projectKey, "BACKEND", "EDIT");
    const patch = op.kind === "update" ? patchIn.pick({ ownerId: true, status: true }).parse(op.patch) : null;
    let done = 0;
    const skipped: string[] = [];
    for (const id of [...new Set(ids)].slice(0, 500)) {
      try {
        if (patch) await applyPatch(ctx, id, patch);
        else if (op.kind === "submit") await transitionContract(ctx, id, "submit");
        else await remove(ctx, id);
        done++;
      } catch (e) { skipped.push(e instanceof Error ? e.message : id); }
    }
    refresh(ctx);
    return { ok: true, data: { done, skipped } };
  } catch (e) { return fail(e); }
}

async function remove(ctx: ProjectContext, id: string) {
  const a = await load(ctx, id);
  if (a.environments.includes("PROD")) throw new Error(`${a.code} is live in Prod, so it can't be deleted.`);
  await prisma.$transaction([...cleanupRecord(ctx.project.id, "API", id), prisma.api.delete({ where: { id } })]);
  await log(ctx, id, `deleted ${a.code} · ${a.method} ${a.path}`, { action: "DELETE", before: { method: a.method, path: a.path, status: a.status } });
}

export async function deleteApi(projectKey: string, id: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "BACKEND", "EDIT");
    await remove(ctx, id);
    refresh(ctx);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function changeContract(projectKey: string, id: string, action: ContractTransition, comment?: string): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "BACKEND", "VIEW");
    if (ctx.project.archivedAt) throw new AccessError("This project is archived.");
    await transitionContract(ctx, id, action, comment);
    refresh(ctx);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function setApiScreens(projectKey: string, id: string, screenIds: string[]): Promise<Result> {
  try {
    const ctx = await requireAccess(projectKey, "BACKEND", "EDIT");
    if (!atLeast(ctx.access.UX, "VIEW")) throw new AccessError();
    const a = await load(ctx, id);
    const n = await replaceLinks(ctx.project.id, { type: "API", id }, "SCREEN", screenIds);
    await log(ctx, id, `linked ${n} screen${n === 1 ? "" : "s"} to ${a.code}`);
    refresh(ctx);
    return { ok: true };
  } catch (e) { return fail(e); }
}
