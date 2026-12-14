import { OrgTimezoneProvider } from "@/components/layout/org-timezone";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-profile";
import { resolveAccessRedirect } from "@/lib/auth/resolve-access";
import { hasExecutiveAccess } from "@/lib/cockpit/access";
import { Sidebar } from "@/components/layout/sidebar";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  const redirectTo = resolveAccessRedirect(user);

  if (redirectTo) {
    redirect(redirectTo);
  }

  // resolveAccessRedirect só retorna null quando user.status === "authorized".
  const { profile, organization } = user as Extract<
    typeof user,
    { status: "authorized" }
  >;

  return (
    <div className="flex min-h-screen">
      <Sidebar userName={profile.name} organizationName={organization.name} role={profile.role} executive={await hasExecutiveAccess()} />
      <main className="min-w-0 flex-1 overflow-y-auto bg-background-subtle p-4 md:p-8">
        <OrgTimezoneProvider timezone={organization.timezone}>{children}</OrgTimezoneProvider>
      </main>
    </div>
  );
}
