"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, Sparkles, Trash2 } from "lucide-react";
import { GithubIcon as Github } from "@/components/shell/logo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { StatusChip } from "@/components/patterns/status-chip";
import { saveAiSettings, saveGithubToken } from "./actions";

export function IntegrationsForm({
  githubMasked, ai, anthropicConfigured,
}: { githubMasked: string | null; ai: { enabled: boolean; model: string; allowActions: boolean }; anthropicConfigured: boolean }) {
  const router = useRouter();
  const [token, setToken] = React.useState("");
  const [s, setS] = React.useState(ai);
  const [pending, start] = React.useTransition();

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-neutral-soft"><Github className="size-5" /></span>
            <div>
              <CardTitle>GitHub</CardTitle>
              <p className="text-[13px] text-fg-muted">Used to import screens and read PR status. Projects can also set their own token.</p>
            </div>
          </div>
          <StatusChip status={githubMasked ? "SUCCESS" : "NOT_STARTED"} label={githubMasked ? "Connected" : "Not connected"} />
        </CardHeader>
        <CardContent className="space-y-3">
          {githubMasked && (
            <div className="flex items-center justify-between rounded-md border border-border bg-bg-subtle px-3 py-2">
              <span className="flex items-center gap-2 font-mono text-[12px]"><KeyRound className="size-4 text-fg-muted" />{githubMasked}</span>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => start(async () => { const r = await saveGithubToken(null); r.ok ? toast.success("Token removed") : toast.error(r.error); router.refresh(); })}>
                <Trash2 /> Remove
              </Button>
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await saveGithubToken(token);
                if (r.ok) { toast.success("Token saved (encrypted)"); setToken(""); router.refresh(); } else toast.error(r.error);
              });
            }}
          >
            <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={githubMasked ? "Replace token…" : "ghp_… or github_pat_…"} aria-label="GitHub personal access token" autoComplete="off" />
            <Button type="submit" disabled={!token || pending}>Save</Button>
          </form>
          <p className="text-[12px] text-fg-subtle">Needs read access to repository contents and pull requests. Stored with AES-256-GCM; never shown again in full.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-brand-soft text-brand-soft-fg"><Sparkles className="size-5" /></span>
            <div>
              <CardTitle>AI Assistant</CardTitle>
              <p className="text-[13px] text-fg-muted">Project-scoped answers with citations, respecting each user’s permissions.</p>
            </div>
          </div>
          <StatusChip status={anthropicConfigured ? "SUCCESS" : "IN_REVIEW"} label={anthropicConfigured ? "API key set" : "API key missing"} />
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-center justify-between">
            <span className="text-[13px] font-medium">Enable the assistant</span>
            <Switch checked={s.enabled} onCheckedChange={(v) => setS({ ...s, enabled: v })} aria-label="Enable the assistant" />
          </label>
          <div className="space-y-1.5">
            <Label>Model</Label>
            <Select value={s.model} onValueChange={(v) => setS({ ...s, model: v })} aria-label="Model" options={[
              { value: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (recommended)" },
              { value: "claude-opus-5-5", label: "Claude Opus 5.5 (most capable)" },
              { value: "claude-haiku-5-5", label: "Claude Haiku 5.5 (fastest)" },
            ]} />
          </div>
          <label className="flex items-center justify-between">
            <span>
              <span className="block text-[13px] font-medium">Allow actions</span>
              <span className="text-[12px] text-fg-muted">e.g. “Mark Settings screen as In Review”. Always asks before acting.</span>
            </span>
            <Switch checked={s.allowActions} onCheckedChange={(v) => setS({ ...s, allowActions: v })} aria-label="Allow actions" />
          </label>
          {!anthropicConfigured && <p className="text-[12px] text-warning">Set ANTHROPIC_API_KEY on the server to turn answers on.</p>}
          <div className="flex justify-end">
            <Button size="sm" disabled={pending} onClick={() => start(async () => { const r = await saveAiSettings(s); r.ok ? toast.success("AI settings saved") : toast.error(r.error); })}>
              Save AI settings
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
