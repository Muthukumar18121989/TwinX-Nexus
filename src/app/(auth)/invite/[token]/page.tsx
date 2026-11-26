import { prisma } from "@/server/db";
import { InviteForm } from "@/features/auth/invite-form";

export const metadata = { title: "Accept invite" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await prisma.invite.findUnique({ where: { token } });
  if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
    return (
      <div className="text-center">
        <h2 className="text-base font-semibold">This invite isn’t valid</h2>
        <p className="mt-1 text-sm text-fg-muted">It may have expired or already been used. Ask your admin for a new one.</p>
      </div>
    );
  }
  const user = await prisma.user.findUnique({ where: { email: invite.email } });
  const project = invite.projectId ? await prisma.project.findUnique({ where: { id: invite.projectId }, select: { name: true } }) : null;
  return <InviteForm token={token} email={invite.email} name={user?.name ?? ""} projectName={project?.name ?? null} role={invite.role} />;
}
