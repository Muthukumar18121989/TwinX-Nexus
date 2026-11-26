import { ModulePlaceholder } from "@/components/patterns/module-placeholder";

export const metadata = { title: "Sprints" };

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  return (
    <ModulePlaceholder
      projectKey={projectKey}
      module="SPRINTS"
      phase={5}
      description="Sprint planning and delivery."
      features={["sprint list", "Kanban board", "burndown and velocity", "carry-over"]}
    />
  );
}
