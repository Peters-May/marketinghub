import { AppShell } from "@/components/shell/AppShell";
import { getSessionUser } from "@/lib/auth/session";
import { allowDemoAuth, DEMO_STAFF } from "@/lib/auth/config";
import { isSeoAllowedAppPath } from "@/lib/auth/roles";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

export default async function StaffAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = (await getSessionUser()) ?? (allowDemoAuth() ? DEMO_STAFF : null);
  if (!user) {
    redirect("/login?next=/app");
  }
  if (user.role === "media_guest") {
    redirect("/media");
  }
  if (user.role === "seo") {
    const pathname = (await headers()).get("x-mh-pathname") ?? "";
    if (!isSeoAllowedAppPath(pathname)) {
      redirect("/app/enquiries");
    }
  }

  return (
    <AppShell
      userName={user.full_name}
      userEmail={user.email}
      accessRole={user.role}
      websiteChat={user.websiteChat}
    >
      {children}
    </AppShell>
  );
}
