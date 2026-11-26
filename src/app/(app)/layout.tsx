import { requireUser } from "@/server/auth/session";
import { getAccessibleProjects } from "@/server/projects";
import { Topbar } from "@/components/shell/topbar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const projects = await getAccessibleProjects(user);
  return (
    <div className="flex h-dvh flex-col">
      <Topbar user={user} projects={projects} />
      <div className="flex min-h-0 flex-1">{children}</div>
    </div>
  );
}
