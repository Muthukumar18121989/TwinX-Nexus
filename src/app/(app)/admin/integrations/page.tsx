import { prisma } from "@/server/db";
import { requireAdmin } from "@/server/rbac/access";
import { decrypt, mask } from "@/lib/crypto";
import { IntegrationsForm } from "@/features/admin/integrations-form";

export const metadata = { title: "Integrations & AI" };

export default async function IntegrationsPage() {
  const admin = await requireAdmin();
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: admin.organizationId } });
  let masked: string | null = null;
  try {
    masked = org.githubTokenEnc ? mask(decrypt(org.githubTokenEnc)) : null;
  } catch {
    masked = "unreadable — re-enter it";
  }
  const ai = (org.aiSettings as { enabled?: boolean; model?: string; allowActions?: boolean } | null) ?? {};
  return (
    <IntegrationsForm
      githubMasked={masked}
      ai={{ enabled: ai.enabled ?? true, model: ai.model ?? "claude-sonnet-5-5", allowActions: ai.allowActions ?? true }}
      anthropicConfigured={!!process.env.ANTHROPIC_API_KEY}
    />
  );
}
