import { redirect } from "next/navigation";
export default async function ProjectIndex({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  redirect(`/p/${projectKey}/overview`);
}
