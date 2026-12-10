"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { AccessLevel, Module, ProjectPhase, Role } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/rbac/access";
import { audit, diff } from "@/server/audit";
import { DEFAULT_MATRIX, LEVELS, MODULES, ROLES } from "@/server/rbac/modules";
import { encrypt } from "@/lib/crypto";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input" };
  if (e && typeof e === "object" && "code" in e && (e as { code: string }).code === "P2002")
    return { ok: false, error: "That already exists." };
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
}

const roleEnum = z.enum(ROLES as [Role, ...Role[]]);
const moduleEnum = z.enum(MODULES as [Module, ...Module[]]);
const levelEnum = z.enum(LEVELS as [AccessLevel, ...AccessLevel[]]);

// ───────────── Users & invites ─────────────

const inviteSchema = z.object({
  email: z.email("Enter a valid email").transform((s) => s.toLowerCase()),
  name: z.string().trim().max(80).optional(),
  isAdmin: z.boolean().default(false),
  projectId: z.string().optional(),
  role: roleEnum.optional(),
});

export async function inviteUser(input: z.input<typeof inviteSchema>): Promise<ActionResult<{ link: string }>> {
  try {
    const admin = await requireAdmin();
    const data = inviteSchema.parse(input);
    if (await prisma.user.findUnique({ where: { email: data.email } })) throw new Error("A user with that email already exists.");
    const token = randomBytes(24).toString("base64url");
    const invite = await prisma.invite.create({
      data: {
        organizationId: admin.organizationId,
        email: data.email,
        token,
        projectId: data.projectId || null,
        role: data.projectId ? data.role ?? null : null,
        invitedById: admin.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
    });
    // Pre-create the user (inactive until accepted) so SSO sign-in and admin flags work.
    const user = await prisma.user.create({
      data: { organizationId: admin.organizationId, email: data.email, name: data.name || null, isAdmin: data.isAdmin, isActive: false },
    });
    if (data.projectId && data.role) {
      await prisma.projectMember.create({ data: { projectId: data.projectId, userId: user.id, role: data.role } });
    }
    await audit({ actorId: admin.id, projectId: data.projectId, action: "INVITE", entityType: "User", entityId: user.id, summary: `Invited ${data.email}`, after: data });
    revalidatePath("/admin/users");
    const base = process.env.AUTH_URL ?? "";
    return { ok: true, data: { link: `${base}/invite/${invite.token}` } };
  } catch (e) {
    return fail(e);
  }
}

/** Project Head: sees and approves every project, but has no admin pages. */
export async function setUserProjectHead(userId: string, isProjectHead: boolean): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const before = await prisma.user.findUniqueOrThrow({ where: { id: userId, organizationId: admin.organizationId } });
    await prisma.user.update({ where: { id: userId }, data: { isProjectHead } });
    await audit({ actorId: admin.id, action: "ROLE_CHANGE", entityType: "User", entityId: userId, summary: `${isProjectHead ? "Made" : "Removed"} ${before.email} ${isProjectHead ? "a" : "as"} Project Head`, before: { isProjectHead: before.isProjectHead }, after: { isProjectHead } });
    revalidatePath("/admin/users");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setUserAdmin(userId: string, isAdmin: boolean): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    if (userId === admin.id && !isAdmin) throw new Error("You can't remove your own admin access.");
    const before = await prisma.user.findUniqueOrThrow({ where: { id: userId, organizationId: admin.organizationId } });
    await prisma.user.update({ where: { id: userId }, data: { isAdmin } });
    await audit({ actorId: admin.id, action: "ROLE_CHANGE", entityType: "User", entityId: userId, summary: `${isAdmin ? "Granted" : "Removed"} admin for ${before.email}`, before: { isAdmin: before.isAdmin }, after: { isAdmin } });
    revalidatePath("/admin/users");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setUserActive(userId: string, isActive: boolean): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    if (userId === admin.id) throw new Error("You can't deactivate yourself.");
    const before = await prisma.user.findUniqueOrThrow({ where: { id: userId, organizationId: admin.organizationId } });
    await prisma.user.update({ where: { id: userId }, data: { isActive } });
    await audit({ actorId: admin.id, action: "UPDATE", entityType: "User", entityId: userId, summary: `${isActive ? "Reactivated" : "Deactivated"} ${before.email}`, before: { isActive: before.isActive }, after: { isActive } });
    revalidatePath("/admin/users");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Projects ─────────────

const projectSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(80),
  key: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,7}$/, "Key must be 2–8 letters or digits, starting with a letter"),
  description: z.string().trim().max(500).optional(),
  phase: z.string().default("DISCOVERY"),
  ownerId: z.string().optional(),
  color: z.string().optional(),
});

export async function createProject(input: z.input<typeof projectSchema>): Promise<ActionResult<{ key: string }>> {
  try {
    const admin = await requireAdmin();
    const data = projectSchema.parse(input);
    const project = await prisma.project.create({
      data: {
        organizationId: admin.organizationId,
        name: data.name,
        key: data.key,
        description: data.description || null,
        phase: data.phase as ProjectPhase,
        ownerId: data.ownerId || admin.id,
        color: data.color || null,
      },
    });
    await audit({ actorId: admin.id, projectId: project.id, action: "CREATE", entityType: "Project", entityId: project.id, summary: `Created project ${project.name}`, after: data });
    revalidatePath("/admin/projects");
    revalidatePath("/projects");
    return { ok: true, data: { key: project.key } };
  } catch (e) {
    return fail(e);
  }
}

export async function updateProject(projectId: string, input: Partial<z.input<typeof projectSchema>>): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const data = projectSchema.partial().omit({ key: true }).parse(input);
    const before = await prisma.project.findUniqueOrThrow({ where: { id: projectId, organizationId: admin.organizationId } });
    const after = await prisma.project.update({
      where: { id: projectId },
      data: { ...data, phase: data.phase as ProjectPhase | undefined },
    });
    const d = diff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>);
    await audit({ actorId: admin.id, projectId, action: "UPDATE", entityType: "Project", entityId: projectId, summary: `Updated project ${after.name}`, ...d });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setProjectArchived(projectId: string, archived: boolean): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const p = await prisma.project.update({
      where: { id: projectId, organizationId: admin.organizationId },
      data: { archivedAt: archived ? new Date() : null },
    });
    await audit({ actorId: admin.id, projectId, action: archived ? "ARCHIVE" : "RESTORE", entityType: "Project", entityId: projectId, summary: `${archived ? "Archived" : "Restored"} ${p.name}` });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Members ─────────────

export async function addMember(projectId: string, userId: string, role: Role): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    roleEnum.parse(role);
    const [project, user] = await Promise.all([
      prisma.project.findUniqueOrThrow({ where: { id: projectId, organizationId: admin.organizationId } }),
      prisma.user.findUniqueOrThrow({ where: { id: userId, organizationId: admin.organizationId } }),
    ]);
    const m = await prisma.projectMember.create({ data: { projectId, userId, role } });
    await prisma.notification.create({
      data: { userId, projectId, kind: "ASSIGNED", title: `You were added to ${project.name} as ${role}`, href: `/p/${project.key}/overview` },
    });
    await audit({ actorId: admin.id, projectId, action: "ROLE_CHANGE", entityType: "ProjectMember", entityId: m.id, summary: `Added ${user.email} as ${role}`, after: { userId, role } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function changeMemberRole(memberId: string, role: Role): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    roleEnum.parse(role);
    const before = await prisma.projectMember.findUniqueOrThrow({ where: { id: memberId }, include: { user: true, project: true } });
    if (before.project.organizationId !== admin.organizationId) throw new Error("Not found");
    await prisma.projectMember.update({ where: { id: memberId }, data: { role } });
    await audit({ actorId: admin.id, projectId: before.projectId, action: "ROLE_CHANGE", entityType: "ProjectMember", entityId: memberId, summary: `Changed ${before.user.email} from ${before.role} to ${role}`, before: { role: before.role }, after: { role } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function removeMember(memberId: string): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const before = await prisma.projectMember.findUniqueOrThrow({ where: { id: memberId }, include: { user: true, project: true } });
    if (before.project.organizationId !== admin.organizationId) throw new Error("Not found");
    await prisma.projectMember.delete({ where: { id: memberId } });
    await audit({ actorId: admin.id, projectId: before.projectId, action: "DELETE", entityType: "ProjectMember", entityId: memberId, summary: `Removed ${before.user.email} (${before.role})`, before: { userId: before.userId, role: before.role } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Permission matrix ─────────────

export async function setPermission(projectId: string | null, role: Role, module: Module, level: AccessLevel): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    roleEnum.parse(role);
    moduleEnum.parse(module);
    levelEnum.parse(level);
    if (projectId) await prisma.project.findUniqueOrThrow({ where: { id: projectId, organizationId: admin.organizationId } });
    const existing = await prisma.rolePermission.findFirst({ where: { organizationId: admin.organizationId, projectId, role, module } });
    if (existing) await prisma.rolePermission.update({ where: { id: existing.id }, data: { level } });
    else await prisma.rolePermission.create({ data: { organizationId: admin.organizationId, projectId, role, module, level } });
    await audit({
      actorId: admin.id,
      projectId,
      action: "PERMISSION_CHANGE",
      entityType: "RolePermission",
      entityId: `${projectId ?? "org"}:${role}:${module}`,
      summary: `${role} → ${module}: ${existing?.level ?? "default"} → ${level}${projectId ? "" : " (org default)"}`,
      before: { level: existing?.level ?? (projectId ? "inherited" : DEFAULT_MATRIX[module][role]) },
      after: { level },
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Org scope: restore the spec defaults. Project scope: drop overrides so the org default applies. */
export async function resetPermissions(projectId: string | null): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    await prisma.rolePermission.deleteMany({ where: { organizationId: admin.organizationId, projectId } });
    if (!projectId) {
      await prisma.rolePermission.createMany({
        data: MODULES.flatMap((m) => ROLES.map((r) => ({ organizationId: admin.organizationId, projectId: null, role: r, module: m, level: DEFAULT_MATRIX[m][r] }))),
      });
    }
    await audit({ actorId: admin.id, projectId, action: "PERMISSION_CHANGE", entityType: "RolePermission", entityId: projectId ?? "org", summary: projectId ? "Cleared project overrides" : "Reset org permissions to defaults" });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ───────────── Integrations & AI ─────────────

const aiSchema = z.object({ enabled: z.boolean(), model: z.string().min(1), allowActions: z.boolean() });

export async function saveAiSettings(input: z.input<typeof aiSchema>): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const data = aiSchema.parse(input);
    const before = await prisma.organization.findUniqueOrThrow({ where: { id: admin.organizationId } });
    await prisma.organization.update({ where: { id: admin.organizationId }, data: { aiSettings: data } });
    await audit({ actorId: admin.id, action: "UPDATE", entityType: "Organization", entityId: admin.organizationId, summary: "Updated AI settings", before: before.aiSettings, after: data });
    revalidatePath("/admin/integrations");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveGithubToken(token: string | null): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    if (token !== null && !/^(gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}$/.test(token.trim()))
      throw new Error("That doesn't look like a GitHub token (ghp_… or github_pat_…).");
    await prisma.organization.update({
      where: { id: admin.organizationId },
      data: { githubTokenEnc: token ? encrypt(token.trim()) : null },
    });
    await audit({ actorId: admin.id, action: "UPDATE", entityType: "Organization", entityId: admin.organizationId, summary: token ? "Set GitHub token" : "Removed GitHub token" });
    revalidatePath("/admin/integrations");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
