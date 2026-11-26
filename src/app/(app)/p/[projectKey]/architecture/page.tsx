import { ModulePlaceholder } from "@/components/patterns/module-placeholder";

export const metadata = { title: "Architecture" };

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  return (
    <ModulePlaceholder
      projectKey={projectKey}
      module="ARCHITECTURE"
      phase={4}
      description="Decisions, diagrams and the tech registry."
      features={["ADRs", "diagrams", "tech stack registry", "NFRs", "architect approvals"]}
    />
  );
}
