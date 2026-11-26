import { NextResponse } from "next/server";
import { getProjectContext } from "@/server/rbac/access";
import { projectDb } from "@/server/db";
import { atLeast } from "@/server/rbac/modules";

/** Cmd+K search. Each entity is only searched if the user can view its module. */
export async function GET(req: Request, { params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  const ctx = await getProjectContext(projectKey).catch(() => null);
  if (!ctx) return NextResponse.json({ hits: [] }, { status: 404 });
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ hits: [] });
  const db = projectDb(ctx.project.id);
  const like = { contains: q, mode: "insensitive" as const };
  const base = `/p/${ctx.project.key}`;
  const can = (m: keyof typeof ctx.access) => atLeast(ctx.access[m], "VIEW");

  const [reqs, screens, apis, tasks] = await Promise.all([
    can("REQUIREMENTS") ? db.requirement.findMany({ where: { OR: [{ title: like }, { code: like }] }, take: 6 }) : [],
    can("UX") ? db.screen.findMany({ where: { OR: [{ name: like }, { code: like }, { route: like }] }, take: 6 }) : [],
    can("BACKEND") ? db.api.findMany({ where: { OR: [{ path: like }, { description: like }] }, take: 6 }) : [],
    can("SPRINTS") ? db.task.findMany({ where: { OR: [{ title: like }, { code: like }] }, take: 6 }) : [],
  ]);
  const hits = [
    ...reqs.map((r) => ({ id: r.id, type: "Requirement", title: `${r.code} · ${r.title}`, href: `${base}/requirements?open=${r.id}` })),
    ...screens.map((s) => ({ id: s.id, type: "Screen", title: `${s.code} · ${s.name}`, subtitle: s.route ?? undefined, href: `${base}/ux/screens/${s.code}` })),
    ...apis.map((a) => ({ id: a.id, type: "API", title: `${a.method} ${a.path}`, href: `${base}/backend?open=${a.id}` })),
    ...tasks.map((t) => ({ id: t.id, type: "Task", title: `${t.code} · ${t.title}`, href: `${base}/sprints?open=${t.id}` })),
  ];
  return NextResponse.json({ hits });
}
