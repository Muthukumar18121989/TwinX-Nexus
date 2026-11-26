import { ModulePlaceholder } from "@/components/patterns/module-placeholder";

export const metadata = { title: "AI Assistant" };

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  return (
    <ModulePlaceholder
      projectKey={projectKey}
      module="AI"
      phase={7}
      description="Ask questions about this project."
      features={["cited answers", "document summaries", "story and test generation", "confirmed actions"]}
    />
  );
}
