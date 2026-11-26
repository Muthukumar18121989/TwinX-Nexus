import type { Module } from "@prisma/client";
import { requirePageAccess } from "@/server/rbac/access";
import { PageHeader } from "@/components/patterns/page-header";
import { EmptyState } from "@/components/patterns/empty-state";
import { Pill } from "@/components/patterns/status-chip";
import { MODULE_LABEL } from "@/server/rbac/modules";
import { titleCase } from "@/lib/utils";

export async function ModulePlaceholder({
  projectKey, module, description, phase, features,
}: { projectKey: string; module: Module; description: string; phase: number; features: string[] }) {
  const ctx = await requirePageAccess(projectKey, module, "VIEW");
  return (
    <>
      <PageHeader
        title={MODULE_LABEL[module]}
        description={description}
        actions={<Pill tone="brand">Your access: {titleCase(ctx.access[module])}</Pill>}
      />
      <EmptyState
        title={`${MODULE_LABEL[module]} arrives in Phase ${phase}`}
        description={`The workspace, permissions and navigation are live. This module will add: ${features.join(", ")}.`}
      />
    </>
  );
}
