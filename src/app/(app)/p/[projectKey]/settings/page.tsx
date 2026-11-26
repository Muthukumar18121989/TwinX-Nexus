import { notFound } from "next/navigation";
import Link from "next/link";
import { requirePageAccess } from "@/server/rbac/access";
import { prisma } from "@/server/db";
import { PageHeader } from "@/components/patterns/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ProjectForm } from "@/features/admin/projects-admin";
import { MembersEditor } from "@/features/admin/members-editor";
import { Shield } from "lucide-react";
import { GithubIcon as Github } from "@/components/shell/logo";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ params }: { params: Promise<{ projectKey: string }> }) {
  const { projectKey } = await params;
  const ctx = await requirePageAccess(projectKey);
  if (!ctx.user.isAdmin) notFound();
  const [project, users] = await Promise.all([
    prisma.project.findUniqueOrThrow({
      where: { id: ctx.project.id },
      include: { members: { include: { user: { select: { id: true, name: true, email: true, image: true } } }, orderBy: { createdAt: "asc" } } },
    }),
    prisma.user.findMany({ where: { organizationId: ctx.user.organizationId, isActive: true }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Project settings" description="Details, members and permission overrides for this project." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent>
            <ProjectForm project={{ id: project.id, key: project.key, name: project.name, description: project.description, phase: project.phase, color: project.color, ownerId: project.ownerId }} users={users} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Members and roles</CardTitle></CardHeader>
          <CardContent>
            <MembersEditor projectId={project.id} members={project.members.map((m) => ({ id: m.id, role: m.role, user: m.user }))} users={users} disabled={!!project.archivedAt} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Permissions</CardTitle>
              <p className="mt-0.5 text-[13px] text-fg-muted">Override the organisation matrix for this project only.</p>
            </div>
          </CardHeader>
          <CardContent>
            <Button variant="secondary" size="sm" asChild>
              <Link href={`/admin/permissions?project=${project.id}`}><Shield /> Edit permission overrides</Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Repository</CardTitle>
              <p className="mt-0.5 text-[13px] text-fg-muted">Connect a GitHub repo to auto-detect screens and components (Phase 6).</p>
            </div>
          </CardHeader>
          <CardContent>
            <Button variant="secondary" size="sm" disabled><Github /> Connect repository</Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
