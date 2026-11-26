"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { acceptInvite } from "./actions";

export function InviteForm({ token, email, name, projectName, role }: { token: string; email: string; name: string; projectName: string | null; role: string | null }) {
  const [state, action, pending] = useActionState(acceptInvite, { error: null });
  return (
    <form action={action} className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">Set up your account</h2>
        <p className="mt-1 text-[13px] text-fg-muted">
          {email}
          {projectName ? ` · joining ${projectName}${role ? ` as ${role}` : ""}` : ""}
        </p>
      </div>
      <input type="hidden" name="token" value={token} />
      <div className="space-y-1.5">
        <Label htmlFor="name">Full name</Label>
        <Input id="name" name="name" defaultValue={name} required autoComplete="name" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" />
        <p className="text-[12px] text-fg-subtle">At least 10 characters.</p>
      </div>
      {state.error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">{state.error}</p>}
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Creating account…" : "Create account"}</Button>
    </form>
  );
}
