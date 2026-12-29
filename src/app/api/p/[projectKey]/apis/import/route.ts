import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { AccessError, requireAccess } from "@/server/rbac/access";
import { audit } from "@/server/audit";
import { nextCode } from "@/server/codes";
import { refreshModules } from "@/server/action";
import { matchApis, parseOpenApi } from "@/features/apis/openapi";
import { contractReset } from "@/features/apis/service";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_CHARS = 3_000_000;
const body = z.object({
  text: z.string().trim().min(1, "Choose a file or paste its contents.").max(MAX_CHARS, "This file is larger than 3 MB."),
  /** Endpoint keys to import. Without it, the reply is only a preview. */
  apply: z.array(z.string()).max(1000).optional(),
  serviceId: z.string().nullable().optional(),
});

/** OpenAPI / Swagger import. A route rather than a server action because spec files can be over 1 MB. */
export async function POST(req: Request, { params }: { params: Promise<{ projectKey: string }> }) {
  try {
    const ctx = await requireAccess((await params).projectKey, "BACKEND", "EDIT");
    const p = ctx.project.id;
    const d = body.parse(await req.json().catch(() => ({ text: "" })));
    const spec = parseOpenApi(d.text);
    const existing = await prisma.api.findMany({ where: { projectId: p } });
    const rows = matchApis(spec.apis, existing);
    if (!d.apply) {
      const seen = new Set(rows.map((r) => r.existing?.id));
      return NextResponse.json({
        title: spec.title, version: spec.version, notes: spec.notes, missing: existing.filter((e) => !seen.has(e.id)).length,
        rows: rows.map((r) => ({ key: r.key, method: r.method, path: r.path, description: r.description, match: r.match, changes: r.changes, code: r.existing?.code ?? null })),
      });
    }
    if (d.serviceId && !(await prisma.service.count({ where: { id: d.serviceId, projectId: p } }))) throw new Error("That service isn't in this project.");
    const wanted = new Set(d.apply);
    const chosen = rows.filter((r) => wanted.has(r.key) && r.match !== "SAME");
    if (!chosen.length) throw new Error("Choose at least one new or changed endpoint.");
    const statusOf = new Map(existing.map((e) => [e.id, e.contractStatus]));
    let created = 0, updated = 0;
    await prisma.$transaction(async (tx) => {
      for (const r of chosen) {
        const json = { ...(r.requestSchema !== null && { requestSchema: r.requestSchema as Prisma.InputJsonValue }), ...(r.responseSchema !== null && { responseSchema: r.responseSchema as Prisma.InputJsonValue }) };
        if (r.existing) {
          const contract = r.changes.some((c) => c !== "description");
          await tx.api.update({ where: { id: r.existing.id }, data: { ...json, path: r.path, ...(r.description && { description: r.description }), ...(contract && contractReset(statusOf.get(r.existing.id)!)) } });
          updated++;
        } else {
          await tx.api.create({ data: { ...json, projectId: p, code: await nextCode(p, ctx.project.key, "API", tx), method: r.method, path: r.path, description: r.description, serviceId: d.serviceId || null } });
          created++;
        }
      }
    }, { timeout: 45_000 });
    await audit({ actorId: ctx.user.id, projectId: p, action: "CREATE", entityType: "ApiImport", entityId: p, summary: `imported ${spec.title}: ${created} new and ${updated} updated API${created + updated === 1 ? "" : "s"}`, after: { created, updated, endpoints: chosen.slice(0, 200).map((r) => `${r.method} ${r.path}`) } });
    refreshModules(ctx.project.key, "backend", "frontend", "architecture");
    return NextResponse.json({ created, updated });
  } catch (e) {
    const error = e instanceof z.ZodError ? e.issues[0]?.message : e instanceof Prisma.PrismaClientKnownRequestError ? "The import couldn't be saved. Someone may have changed these APIs; preview it again." : e instanceof Error ? e.message : "Import failed.";
    return NextResponse.json({ error }, { status: e instanceof AccessError ? 403 : 400 });
  }
}
