import { requirePageAccess } from "@/server/rbac/access";
import { NavTabs } from "@/components/ui/tabs";

export default async function BackendLayout({ children, params }: { children: React.ReactNode; params: Promise<{ projectKey: string }> }) {
  const ctx = await requirePageAccess((await params).projectKey, "BACKEND", "VIEW");
  const base = `/p/${ctx.project.key}/backend`;
  return (
    <>
      <div className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight">Backend</h1>
        <p className="mt-1 text-sm text-fg-muted">Every endpoint, its contract and where it’s live, plus the services and databases behind them.</p>
      </div>
      <NavTabs tabs={[{ href: base, label: "APIs", exact: true }, { href: `${base}/services`, label: "Services & databases" }]} />
      <div className="pt-5">{children}</div>
    </>
  );
}
