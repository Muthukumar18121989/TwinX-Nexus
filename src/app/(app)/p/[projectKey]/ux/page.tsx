import { redirect } from "next/navigation";

export default async function Page({ params }: { params: Promise<{ projectKey: string }> }) {
  redirect(`/p/${(await params).projectKey}/ux/screens`);
}
