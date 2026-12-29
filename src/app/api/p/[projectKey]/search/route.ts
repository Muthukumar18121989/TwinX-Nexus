import { NextResponse } from "next/server";
import { getProjectContext } from "@/server/rbac/access";
import { projectDb } from "@/server/db";
import { registryByCategory } from "@/features/registry/config";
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

  const [reqs, screens, apis, tasks, epics, stories, docs, prds, flows, components, services, adrs, diagrams, tech] = await Promise.all([
    can("REQUIREMENTS") ? db.requirement.findMany({ where: { OR: [{ title: like }, { code: like }, { descriptionText: like }] }, take: 6 }) : [],
    can("UX") ? db.screen.findMany({ where: { OR: [{ name: like }, { code: like }, { route: like }] }, take: 6 }) : [],
    can("BACKEND") ? db.api.findMany({ where: { OR: [{ path: like }, { code: like }, { description: like }] }, take: 6 }) : [],
    can("SPRINTS") ? db.task.findMany({ where: { OR: [{ title: like }, { code: like }] }, take: 6 }) : [],
    can("REQUIREMENTS") ? db.epic.findMany({ where: { OR: [{ title: like }, { code: like }] }, take: 4, select: { id: true, code: true, title: true } }) : [],
    can("REQUIREMENTS") ? db.userStory.findMany({ where: { OR: [{ iWant: like }, { code: like }, { asA: like }] }, take: 5, select: { id: true, code: true, iWant: true } }) : [],
    // Documents match on title, tags, or the text extracted from the current file.
    can("REQUIREMENTS") ? db.document.findMany({ where: { OR: [{ title: like }, { tags: { has: q.toLowerCase() } }, { versions: { some: { extractedText: like } } }] }, take: 5, select: { id: true, title: true, kind: true } }) : [],
    can("REQUIREMENTS") ? db.prdDoc.findMany({ where: { OR: [{ title: like }, { contentText: like }] }, take: 4, select: { id: true, title: true } }) : [],
    can("UX") ? db.userFlow.findMany({ where: { OR: [{ name: like }, { code: like }, { persona: like }] }, take: 4, select: { id: true, code: true, name: true } }) : [],
    can("UX") ? db.component.findMany({ where: { name: like }, take: 4, select: { id: true, name: true } }) : [],
    can("BACKEND") ? db.service.findMany({ where: { OR: [{ name: like }, { description: like }, { tables: { has: q } }] }, take: 4, select: { id: true, name: true } }) : [],
    can("ARCHITECTURE") ? db.adr.findMany({ where: { OR: [{ title: like }, { code: like }, { context: like }, { decision: like }] }, take: 5, select: { id: true, code: true, title: true } }) : [],
    can("ARCHITECTURE") ? db.diagram.findMany({ where: { OR: [{ title: like }, { description: like }] }, take: 4, select: { id: true, title: true } }) : [],
    can("ARCHITECTURE") ? db.techItem.findMany({ where: { name: like }, take: 5, select: { id: true, name: true, category: true } }) : [],
  ]);
  const hits = [
    ...reqs.map((r) => ({ id: r.id, type: "Requirement", title: `${r.code} · ${r.title}`, href: `${base}/requirements?open=${r.id}` })),
    ...epics.map((e) => ({ id: e.id, type: "Epic", title: `${e.code} · ${e.title}`, href: `${base}/requirements/backlog?open=EPIC:${e.id}` })),
    ...stories.map((u) => ({ id: u.id, type: "Story", title: `${u.code} · I want ${u.iWant}`, href: `${base}/requirements/backlog?open=USER_STORY:${u.id}` })),
    ...docs.map((d) => ({ id: d.id, type: "Document", title: d.title, href: `${base}/requirements/documents?open=${d.id}` })),
    ...prds.map((d) => ({ id: d.id, type: "PRD", title: d.title, href: `${base}/requirements/prd/${d.id}` })),
    ...screens.map((s) => ({ id: s.id, type: "Screen", title: `${s.code} · ${s.name}`, subtitle: s.route ?? undefined, href: `${base}/ux/screens/${s.code}` })),
    ...flows.map((f) => ({ id: f.id, type: "Flow", title: `${f.code} · ${f.name}`, href: `${base}/ux/flows/${f.id}` })),
    ...components.map((c) => ({ id: c.id, type: "Component", title: c.name, href: `${base}/ux/components?open=${c.id}` })),
    ...apis.map((a) => ({ id: a.id, type: "API", title: `${a.method} ${a.path}`, href: `${base}/backend?open=${a.id}` })),
    ...services.map((s) => ({ id: s.id, type: "Service", title: s.name, href: `${base}/backend/services?open=${s.id}` })),
    ...adrs.map((a) => ({ id: a.id, type: "Decision", title: `${a.code} · ${a.title}`, href: `${base}/architecture?open=${a.id}` })),
    ...diagrams.map((d) => ({ id: d.id, type: "Diagram", title: d.title, href: `${base}/architecture/diagrams?open=${d.id}` })),
    ...tech.flatMap((t) => { const r = registryByCategory(t.category); return r ? [{ id: t.id, type: r.singular, title: t.name, href: `${base}/architecture/${r.slug}?open=${t.id}` }] : []; }),
    ...tasks.map((t) => ({ id: t.id, type: "Task", title: `${t.code} · ${t.title}`, href: `${base}/sprints?open=${t.id}` })),
  ];
  return NextResponse.json({ hits });
}
