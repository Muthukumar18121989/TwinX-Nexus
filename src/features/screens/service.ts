import "server-only";
import type { ApprovalState, DesignStatus, Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { notifyApprovers, notifyUser } from "@/server/notify";
import type { ProjectContext } from "@/server/rbac/access";
import { atLeast } from "@/server/rbac/modules";
import { isEditableStatus } from "./labels";

export type ScreenTransition = "start" | "submit" | "withdraw" | "approve" | "changes" | "handoff" | "reopen";

const RULES: Record<ScreenTransition, { from: DesignStatus[]; to: DesignStatus; level: "EDIT" | "APPROVE"; verb: string }> = {
  start: { from: ["WIREFRAME"], to: "IN_DESIGN", level: "EDIT", verb: "started designing" },
  submit: { from: ["WIREFRAME", "IN_DESIGN"], to: "IN_REVIEW", level: "EDIT", verb: "submitted for design review" },
  withdraw: { from: ["IN_REVIEW"], to: "IN_DESIGN", level: "EDIT", verb: "withdrew from review" },
  approve: { from: ["IN_REVIEW"], to: "APPROVED", level: "APPROVE", verb: "approved the design for" },
  changes: { from: ["IN_REVIEW"], to: "IN_DESIGN", level: "APPROVE", verb: "requested design changes on" },
  handoff: { from: ["APPROVED"], to: "HANDED_OFF", level: "EDIT", verb: "handed off to development" },
  reopen: { from: ["APPROVED", "HANDED_OFF"], to: "IN_DESIGN", level: "EDIT", verb: "started a new version of" },
};

const APPROVAL_OF: Record<DesignStatus, ApprovalState> = { WIREFRAME: "DRAFT", IN_DESIGN: "DRAFT", IN_REVIEW: "IN_REVIEW", APPROVED: "APPROVED", HANDED_OFF: "APPROVED" };

export type ScreenSnapshot = {
  figmaUrl: string | null; a11yNotes: string | null; responsiveNotes: Record<string, string> | null;
  components: { name: string; type: string | null; variant: string | null; states: string[]; functionality: string | null; validationRules: string | null; dataBinding: string | null; interactions: string | null; target: string | null }[];
};

async function snapshotOf(tx: Prisma.TransactionClient, screenId: string): Promise<ScreenSnapshot> {
  const s = await tx.screen.findUniqueOrThrow({ where: { id: screenId }, include: { components: { orderBy: { order: "asc" }, include: { component: true } } } });
  const targets = await tx.screen.findMany({ where: { projectId: s.projectId, id: { in: s.components.map((c) => c.targetScreenId).filter((x): x is string => !!x) } }, select: { id: true, code: true, name: true } });
  const target = new Map(targets.map((t) => [t.id, `${t.code} · ${t.name}`]));
  return {
    figmaUrl: s.figmaUrl, a11yNotes: s.a11yNotes, responsiveNotes: s.responsiveNotes as Record<string, string> | null,
    components: s.components.map((c) => ({
      name: c.instanceName || c.component.name, type: c.component.category, variant: c.variant, states: c.states, functionality: c.functionality,
      validationRules: c.validationRules, dataBinding: c.dataBinding, interactions: c.interactions, target: c.targetScreenId ? target.get(c.targetScreenId) ?? null : null,
    })),
  };
}

/** Loads a screen and refuses if its design is locked (in review, approved or handed off). */
export async function editableScreen(ctx: ProjectContext, where: Prisma.ScreenWhereInput) {
  const s = await prisma.screen.findFirst({ where: { AND: [where, { projectId: ctx.project.id }] } });
  if (!s) throw new Error("That screen isn't in this project.");
  if (!isEditableStatus(s.designStatus))
    throw new Error(s.designStatus === "IN_REVIEW" ? `${s.code} is in review. Withdraw it to make changes.` : `${s.code} is approved and locked. Start a new version to change it.`);
  return s;
}

/** The one place a screen's design changes status. Used by the screen page, the library and the dashboard. */
export async function transitionScreen(ctx: ProjectContext, id: string, action: ScreenTransition, comment?: string) {
  const rule = RULES[action];
  if (!atLeast(ctx.access.UX, rule.level)) throw new Error(rule.level === "APPROVE" ? "Only approvers can do that." : "You can't edit designs.");
  const note = comment?.trim() || null;
  if (action === "changes" && !note) throw new Error("Say what needs to change.");
  const s = await prisma.screen.findFirst({
    where: { id, projectId: ctx.project.id },
    include: { _count: { select: { components: true } }, versions: { where: { storageKey: { not: null } }, select: { id: true }, take: 1 } },
  });
  if (!s) throw new Error("That screen isn't in this project.");
  if (!rule.from.includes(s.designStatus)) throw new Error(`${s.code} has already moved on. Refresh to see its current status.`);
  if ((action === "submit" || action === "handoff") && !s.versions.length && !s.figmaUrl) throw new Error(`Add a preview image or a Figma link to ${s.code} first, so there's something to look at.`);
  if (action === "handoff" && !s._count.components) throw new Error(`List at least one component on ${s.code} before handing it off.`);

  const version = action === "reopen" ? s.version + 1 : s.version;
  await prisma.$transaction(async (tx) => {
    // Guard on the status we read, so two people acting at once can't both succeed.
    const { count } = await tx.screen.updateMany({
      where: { id, designStatus: s.designStatus, version: s.version },
      data: { designStatus: rule.to, version, ...(action === "handoff" && { readyForDevAt: new Date() }), ...(action === "reopen" && { readyForDevAt: null }) },
    });
    if (!count) throw new Error(`Someone else just changed ${s.code}. Refresh and try again.`);
    if (action === "approve") {
      const snapshot = (await snapshotOf(tx, id)) as unknown as Prisma.InputJsonValue;
      await tx.screenVersion.upsert({ where: { screenId_version: { screenId: id, version } }, create: { projectId: ctx.project.id, screenId: id, version, createdById: ctx.user.id, snapshot }, update: { snapshot } });
    }
    if (action === "reopen") await tx.screenVersion.create({ data: { projectId: ctx.project.id, screenId: id, version, createdById: ctx.user.id, note } });
    if (["submit", "withdraw", "approve", "changes"].includes(action))
      await tx.approval.create({ data: { projectId: ctx.project.id, entityType: "SCREEN", entityId: id, fromState: APPROVAL_OF[s.designStatus], toState: action === "changes" ? "CHANGES_REQUESTED" : APPROVAL_OF[rule.to], actorId: ctx.user.id, comment: note } });
  });

  await audit({
    actorId: ctx.user.id, projectId: ctx.project.id, action: action === "approve" ? "APPROVE" : "UPDATE", entityType: "Screen", entityId: id,
    summary: `${rule.verb} ${s.code} · ${s.name}${action === "changes" ? `: “${note!.slice(0, 200)}”` : ""}`,
    before: { designStatus: s.designStatus, version: s.version }, after: { designStatus: rule.to, version },
  });
  const href = `/p/${ctx.project.key}/ux/screens/${s.code}`;
  const label = `${s.code} · ${s.name}`;
  if (action === "submit") await notifyApprovers(ctx.project, "UX", { kind: "APPROVAL_REQUESTED", title: `${label} is ready for design review`, href }, ctx.user.id);
  if (action === "approve") await notifyUser(s.designerId, ctx.project.id, { kind: "STATUS_CHANGED", title: `${label} design was approved`, href }, ctx.user.id);
  if (action === "changes") await notifyUser(s.designerId, ctx.project.id, { kind: "STATUS_CHANGED", title: `Design changes requested on ${label}`, href }, ctx.user.id);
  if (action === "handoff" || (action === "reopen" && s.designStatus === "HANDED_OFF")) {
    // The assigned developer, or every frontend developer when nobody is assigned yet.
    const devs = s.developerId ? [s.developerId] : (await prisma.projectMember.findMany({ where: { projectId: ctx.project.id, role: "FE", user: { isActive: true } }, select: { userId: true } })).map((m) => m.userId);
    const title = action === "handoff" ? `${label} is ready for development` : `${label} is being redesigned (v${version})`;
    for (const d of devs) await notifyUser(d, ctx.project.id, { kind: "STATUS_CHANGED", title, href }, ctx.user.id);
  }
}
