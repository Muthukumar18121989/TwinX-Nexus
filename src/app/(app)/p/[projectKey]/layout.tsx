import { requirePageAccess } from "@/server/rbac/access";
import { visibleNav } from "@/lib/nav";
import { ROLE_LABEL } from "@/server/rbac/modules";
import { prisma } from "@/server/db";
import { Sidebar, MobileModuleNav } from "@/components/shell/sidebar";
import { Archive } from "lucide-react";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  const ctx = await requirePageAccess(projectKey);
  const project = await prisma.project.findUniqueOrThrow({ where: { id: ctx.project.id }, select: { color: true } });
  const slugs = visibleNav(ctx.access, ctx.user.isAdmin).map((n) => n.slug);
  const roleLabel = ctx.role ? ROLE_LABEL[ctx.role] : "Admin";
  return (
    <>
      <Sidebar projectKey={ctx.project.key} projectName={ctx.project.name} color={project.color} slugs={slugs} roleLabel={roleLabel} />
      <main className="min-w-0 flex-1 overflow-y-auto">
        <MobileModuleNav projectKey={ctx.project.key} slugs={slugs} />
        {ctx.project.archivedAt && (
          <div className="flex items-center gap-2 border-b border-border bg-warning-soft px-6 py-2 text-[13px] text-warning">
            <Archive className="size-4" /> This project is archived and read-only.
          </div>
        )}
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">{children}</div>
      </main>
    </>
  );
}
