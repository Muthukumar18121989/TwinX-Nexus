"use client";
import * as React from "react";
import { useActionState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { emailSignIn, passwordSignIn, providerSignIn } from "./actions";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.7 2.3 2.4 6.6 2.4 12s4.3 9.7 9.6 9.7c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" /></svg>
  );
}
function MicrosoftIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden><path fill="#F25022" d="M2 2h9.5v9.5H2z" /><path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z" /><path fill="#00A4EF" d="M2 12.5h9.5V22H2z" /><path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z" /></svg>
  );
}

export function LoginForm({
  providers, initialError, callbackUrl,
}: { providers: { google: boolean; microsoft: boolean; email: boolean }; initialError: string | null; callbackUrl?: string }) {
  const [state, action, pending] = useActionState(passwordSignIn, { error: initialError });
  const [mailState, mailAction, mailPending] = useActionState(emailSignIn, { error: null });
  const sso = providers.google || providers.microsoft;
  return (
    <div className="space-y-5">
      {sso && (
        <div className="grid gap-2">
          {providers.google && (
            <form action={providerSignIn.bind(null, "google")}>
              <Button variant="secondary" className="w-full" type="submit"><GoogleIcon /> Continue with Google</Button>
            </form>
          )}
          {providers.microsoft && (
            <form action={providerSignIn.bind(null, "microsoft-entra-id")}>
              <Button variant="secondary" className="w-full" type="submit"><MicrosoftIcon /> Continue with Microsoft</Button>
            </form>
          )}
          <div className="relative py-1 text-center text-[12px] text-fg-subtle before:absolute before:left-0 before:right-0 before:top-1/2 before:h-px before:bg-border">
            <span className="relative bg-surface px-2">or with email</span>
          </div>
        </div>
      )}
      <form action={action} className="space-y-4">
        <input type="hidden" name="callbackUrl" value={callbackUrl ?? ""} />
        <div className="space-y-1.5">
          <Label htmlFor="email">Work email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@company.com" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        {state.error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">{state.error}</p>}
        <Button type="submit" className="w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
      </form>
      {providers.email && (
        <form action={mailAction} className="space-y-2 border-t border-border pt-4">
          <Label htmlFor="ml-email">Or get a sign-in link</Label>
          <div className="flex gap-2">
            <Input id="ml-email" name="email" type="email" required placeholder="you@company.com" />
            <Button type="submit" variant="secondary" disabled={mailPending}><Mail /> Send</Button>
          </div>
          {mailState.error && <p role="alert" className="text-[13px] text-danger">{mailState.error}</p>}
        </form>
      )}
    </div>
  );
}
