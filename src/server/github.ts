import "server-only";
import { prisma } from "@/server/db";
import { decrypt } from "@/lib/crypto";
import { parsePrUrl } from "@/features/build/rules";

/** The project's own GitHub token, or the organisation's. Null means public repositories only. */
export async function githubToken(project: { id: string; organizationId: string }) {
  const [repo, org] = await Promise.all([
    prisma.repoConnection.findFirst({ where: { projectId: project.id, tokenEncrypted: { not: null } }, select: { tokenEncrypted: true } }),
    prisma.organization.findUnique({ where: { id: project.organizationId }, select: { githubTokenEnc: true } }),
  ]);
  const enc = repo?.tokenEncrypted ?? org?.githubTokenEnc;
  return enc ? decrypt(enc) : null;
}

export type PrState = "DRAFT" | "OPEN" | "MERGED" | "CLOSED";

export async function fetchPr(url: string, token: string | null): Promise<{ status: PrState; branch: string | null }> {
  const pr = parsePrUrl(url);
  if (!pr) throw new Error("That isn't a GitHub pull request link.");
  const api = process.env.GITHUB_API_URL || "https://api.github.com";
  const res = await fetch(`${api}/repos/${pr.owner}/${pr.repo}/pulls/${pr.number}`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "twinx-nexus", ...(token && { Authorization: `Bearer ${token}` }) },
    cache: "no-store", signal: AbortSignal.timeout(8000),
  }).catch(() => { throw new Error("GitHub couldn't be reached. Try again in a minute."); });
  const label = `${pr.owner}/${pr.repo}#${pr.number}`;
  if (res.status === 401) throw new Error("GitHub rejected the saved token. An admin can replace it under Integrations.");
  if (res.status === 404) throw new Error(token ? `GitHub can't find ${label}, or the saved token can't read it.` : `GitHub can't find ${label}. If the repository is private, an admin needs to add a token under Integrations.`);
  if (res.status === 403 || res.status === 429) throw new Error("GitHub's request limit was reached, or access is restricted. Try again later.");
  if (!res.ok) throw new Error(`GitHub answered with an error (${res.status}).`);
  const d = (await res.json()) as { state?: string; draft?: boolean; merged_at?: string | null; head?: { ref?: string } };
  return { status: d.merged_at ? "MERGED" : d.state === "closed" ? "CLOSED" : d.draft ? "DRAFT" : "OPEN", branch: d.head?.ref ?? null };
}
