export function DrawerSection({ title, actions, children, count }: { title: string; actions?: React.ReactNode; children: React.ReactNode; count?: number }) {
  return (
    <section className="border-t border-border pt-5 first:border-t-0 first:pt-0">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-fg-subtle">
          {title}
          {count !== undefined && <span className="ml-1.5 rounded-full bg-neutral-soft px-1.5 text-[11px] font-medium normal-case tracking-normal text-fg-muted">{count}</span>}
        </h3>
        {actions}
      </div>
      {children}
    </section>
  );
}
