import { requirePageAccess } from "@/server/rbac/access";

export default async function UxLayout({ children, params }: { children: React.ReactNode; params: Promise<{ projectKey: string }> }) {
  await requirePageAccess((await params).projectKey, "UX", "VIEW");
  return children;
}
