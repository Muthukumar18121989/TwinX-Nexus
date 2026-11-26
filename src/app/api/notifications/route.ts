import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth/session";
import { prisma } from "@/server/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const items = await prisma.notification.findMany({
    where: { userId: user.id },
    include: { project: { select: { key: true } } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return NextResponse.json({
    items: items.map((n) => ({ id: n.id, title: n.title, href: n.href, kind: n.kind, readAt: n.readAt, createdAt: n.createdAt, projectKey: n.project?.key ?? null })),
  });
}

const body = z.union([z.object({ all: z.literal(true) }), z.object({ id: z.string() })]);

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null, ...("id" in parsed.data ? { id: parsed.data.id } : {}) },
    data: { readAt: new Date() },
  });
  return NextResponse.json({ ok: true });
}
