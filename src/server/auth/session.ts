import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/server/db";

/** Loads the signed-in user fresh from the DB (admin flag and active state can change). */
export const getCurrentUser = cache(async () => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, image: true, isAdmin: true, isProjectHead: true, isActive: true, organizationId: true },
  });
  if (!user?.isActive) return null;
  return user;
});

/** Admins and Project Heads see every project in the org. */
export function seesAllProjects(user: { isAdmin: boolean; isProjectHead: boolean }) {
  return user.isAdmin || user.isProjectHead;
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
