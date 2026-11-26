import { requireAdmin } from "@/server/rbac/access";
import { NavTabs } from "@/components/ui/tabs";
import { PageHeader } from "@/components/patterns/page-header";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <main className="min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader eyebrow="Admin" title="Workspace administration" description="Users, projects, permissions and integrations for your organisation." />
        <NavTabs
          tabs={[
            { href: "/admin/users", label: "Users" },
            { href: "/admin/projects", label: "Projects" },
            { href: "/admin/permissions", label: "Permissions" },
            { href: "/admin/audit", label: "Audit log" },
            { href: "/admin/integrations", label: "Integrations & AI" },
          ]}
        />
        <div className="pt-6">{children}</div>
      </div>
    </main>
  );
}
