import { ModulePlaceholder } from "@/components/patterns/module-placeholder";

export const metadata = { title: "Deployments" };

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  return (
    <ModulePlaceholder
      projectKey={projectKey}
      module="DEPLOYMENTS"
      phase={5}
      description="Releases and environments."
      features={["release log", "readiness sign-offs", "environment board"]}
    />
  );
}
