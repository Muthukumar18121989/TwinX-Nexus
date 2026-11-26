import { Logo } from "@/components/shell/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="hero-surface relative flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo size={40} />
          <h1 className="mt-4 text-xl font-semibold tracking-tight">TwinX Nexus</h1>
          <p className="mt-1 text-sm text-fg-muted">From requirement to release, in one place.</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-6 shadow-md">{children}</div>
        <p className="mt-6 text-center text-[12px] text-fg-subtle">Access is by invitation. Ask a workspace admin if you need an account.</p>
      </div>
    </main>
  );
}
