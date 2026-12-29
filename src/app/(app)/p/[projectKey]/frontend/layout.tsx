import { requirePageAccess } from "@/server/rbac/access";

export default async function FrontendLayout({ children, params }: { children: React.ReactNode; params: Promise<{ projectKey: string }> }) {
  await requirePageAccess((await params).projectKey, "FRONTEND", "VIEW");
  return children;
}
