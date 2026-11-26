import { ModulePlaceholder } from "@/components/patterns/module-placeholder";

export const metadata = { title: "UX" };

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  return (
    <ModulePlaceholder
      projectKey={projectKey}
      module="UX"
      phase={3}
      description="Information architecture, flows, screens and components."
      features={["IA tree", "user flows", "screen library", "developer handoff", "component library"]}
    />
  );
}
