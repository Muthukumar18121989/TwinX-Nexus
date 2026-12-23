import { NavTabs } from "@/components/ui/tabs";

/** Title and tabs for the UX list pages. Detail pages (a screen, a flow) use the space for their own header. */
export function UxHeader({ projectKey }: { projectKey: string }) {
  const base = `/p/${projectKey}/ux`;
  return (
    <div className="mb-5">
      <h1 className="text-xl font-semibold tracking-tight">UX</h1>
      <p className="mb-5 mt-1 text-sm text-fg-muted">How it’s organised, how people move through it, and every screen ready for developers to build.</p>
      <NavTabs
        tabs={[
          { href: `${base}/screens`, label: "Screens" },
          { href: `${base}/flows`, label: "User flows" },
          { href: `${base}/ia`, label: "Information architecture" },
          { href: `${base}/components`, label: "Components" },
        ]}
      />
    </div>
  );
}
