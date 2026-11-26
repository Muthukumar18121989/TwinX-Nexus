import { ModulePlaceholder } from "@/components/patterns/module-placeholder";

export const metadata = { title: "Frontend" };

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  return (
    <ModulePlaceholder
      projectKey={projectKey}
      module="FRONTEND"
      phase={4}
      description="Screen production tracker."
      features={["build tracker", "per-screen checklist", "PR status", "design vs build comparison"]}
    />
  );
}
