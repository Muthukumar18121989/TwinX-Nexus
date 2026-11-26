import { ModulePlaceholder } from "@/components/patterns/module-placeholder";

export const metadata = { title: "Backend" };

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  return (
    <ModulePlaceholder
      projectKey={projectKey}
      module="BACKEND"
      phase={4}
      description="APIs, services and databases."
      features={["API tracker", "OpenAPI import", "service and database list"]}
    />
  );
}
