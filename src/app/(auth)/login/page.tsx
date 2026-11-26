import { redirect } from "next/navigation";
import { enabledProviders } from "@/auth";
import { getCurrentUser } from "@/server/auth/session";
import { LoginForm } from "@/features/auth/login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  if (await getCurrentUser()) redirect("/projects");
  const sp = await searchParams;
  const error =
    sp.error === "NotInvited" || sp.error === "AccessDenied"
      ? "That account hasn’t been invited to TwinX Nexus yet."
      : sp.error
        ? "Sign-in failed. Please try again."
        : null;
  return <LoginForm providers={enabledProviders} initialError={error} callbackUrl={sp.callbackUrl} />;
}
