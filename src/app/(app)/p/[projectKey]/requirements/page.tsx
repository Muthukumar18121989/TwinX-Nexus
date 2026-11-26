import { ModulePlaceholder } from "@/components/patterns/module-placeholder";

export const metadata = { title: "Requirements" };

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  return (
    <ModulePlaceholder
      projectKey={projectKey}
      module="REQUIREMENTS"
      phase={2}
      description="Documents, requirements register, backlog and PRDs."
      features={["document library", "requirements register", "epics and stories", "PRD editor", "traceability"]}
    />
  );
}
