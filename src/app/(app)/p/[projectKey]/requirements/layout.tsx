import { requirePageAccess } from "@/server/rbac/access";
import { NavTabs } from "@/components/ui/tabs";

export default async function RequirementsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  const ctx = await requirePageAccess(projectKey, "REQUIREMENTS", "VIEW");
  const base = `/p/${ctx.project.key}/requirements`;
  return (
    <>
      <div className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight">Requirements</h1>
        <p className="mt-1 text-sm text-fg-muted">What we’re building and why: the register, the backlog, source documents and PRDs.</p>
      </div>
      <NavTabs
        tabs={[
          { href: base, label: "Register", exact: true },
          { href: `${base}/backlog`, label: "Epics & stories" },
          { href: `${base}/documents`, label: "Documents" },
          { href: `${base}/prd`, label: "PRDs" },
        ]}
      />
      <div className="pt-5">{children}</div>
    </>
  );
}
