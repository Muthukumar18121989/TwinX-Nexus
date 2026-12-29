import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

export function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input" };
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
}

/** Everything that shows design data: the UX module and the dashboards. */
export function refreshUx(projectKey: string) {
  revalidatePath(`/p/${projectKey}/ux`, "layout");
  revalidatePath("/dashboard");
}
