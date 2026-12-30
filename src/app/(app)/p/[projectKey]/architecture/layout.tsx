import { requirePageAccess } from "@/server/rbac/access";
import { NavTabs } from "@/components/ui/tabs";
import { REGISTRIES } from "@/features/registry/config";

export default async function ArchitectureLayout({ children, params }: { children: React.ReactNode; params: Promise<{ projectKey: string }> }) {
  const ctx = await requirePageAccess((await params).projectKey, "ARCHITECTURE", "VIEW");
  const base = `/p/${ctx.project.key}/architecture`;
  return (
    <>
      <div className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight">Architecture</h1>
        <p className="mt-1 text-sm text-fg-muted">The decisions behind the product, how it fits together, and what’s waiting for the architect’s sign-off.</p>
      </div>
      <div className="overflow-x-auto overflow-y-hidden whitespace-nowrap">
        <NavTabs tabs={[{ href: base, label: "Decisions", exact: true }, { href: `${base}/diagrams`, label: "Diagrams" }, ...REGISTRIES.map((r) => ({ href: `${base}/${r.slug}`, label: r.title })), { href: `${base}/sign-offs`, label: "Sign-offs" }]} />
      </div>
      <div className="pt-5">{children}</div>
    </>
  );
}
