"use server";

import { AuthError } from "next-auth";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { signIn } from "@/auth";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";

export async function passwordSignIn(_: unknown, form: FormData) {
  try {
    await signIn("credentials", {
      email: String(form.get("email") ?? "").toLowerCase(),
      password: String(form.get("password") ?? ""),
      redirectTo: String(form.get("callbackUrl") || "/dashboard"),
    });
    return { error: null };
  } catch (e) {
    if (e instanceof AuthError) return { error: "That email and password don’t match an active account." };
    throw e; // NEXT_REDIRECT
  }
}

export async function providerSignIn(provider: "google" | "microsoft-entra-id") {
  await signIn(provider, { redirectTo: "/dashboard" });
}

export async function emailSignIn(_: unknown, form: FormData) {
  try {
    await signIn("nodemailer", { email: String(form.get("email") ?? "").toLowerCase(), redirectTo: "/dashboard" });
    return { error: null };
  } catch (e) {
    if (e instanceof AuthError) return { error: "We couldn’t send a link to that address." };
    throw e;
  }
}

const acceptSchema = z.object({
  token: z.string().min(10),
  name: z.string().trim().min(2, "Enter your name"),
  password: z.string().min(10, "Use at least 10 characters"),
});

export async function acceptInvite(_: unknown, form: FormData) {
  const parsed = acceptSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const invite = await prisma.invite.findUnique({ where: { token: parsed.data.token } });
  if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) return { error: "This invite has expired or was already used." };
  const user = await prisma.user.update({
    where: { email: invite.email },
    data: { name: parsed.data.name, passwordHash: await bcrypt.hash(parsed.data.password, 12), isActive: true, emailVerified: new Date() },
  });
  await prisma.invite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } });
  await audit({ actorId: user.id, projectId: invite.projectId, action: "UPDATE", entityType: "User", entityId: user.id, summary: `${user.email} accepted their invite` });
  await signIn("credentials", { email: invite.email, password: parsed.data.password, redirectTo: "/dashboard" });
  return { error: null };
}
