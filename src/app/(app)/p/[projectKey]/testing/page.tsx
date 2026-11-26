import { ModulePlaceholder } from "@/components/patterns/module-placeholder";

export const metadata = { title: "Testing" };

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  return (
    <ModulePlaceholder
      projectKey={projectKey}
      module="TESTING"
      phase={5}
      description="Test cases, runs and defects."
      features={["test cases", "test runs", "defect tracker", "coverage per screen"]}
    />
  );
}
