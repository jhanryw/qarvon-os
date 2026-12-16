import { OrgTimezoneProvider } from "@/components/layout/org-timezone";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-profile";
import { resolveAccessRedirect } from "@/lib/auth/resolve-access";
import { hasExecutiveAccess } from "@/lib/cockpit/access";
import { Sidebar } from "@/components/layout/sidebar";
import { Pwa } from "@/components/notifications/pwa";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { pwaMetadata, pwaViewport } from "@/lib/notifications/metadata";

export const metadata = pwaMetadata;
export const viewport = pwaViewport;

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

  // falha (ex.: migration ainda não aplicada) não derruba o layout: sem contador
  let unread = 0;
  if (can(profile.role, "traffic.write")) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabela fora de types/database.ts
    const db = (await createClient()) as any;
    const { count } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("profile_id", profile.id).is("read_at", null).is("archived_at", null);
    unread = count ?? 0;
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Pwa unread={unread} />
      <Sidebar userName={profile.name} organizationName={organization.name} role={profile.role} executive={await hasExecutiveAccess()} unread={unread} />
      <main className="min-w-0 flex-1 overflow-y-auto bg-background-subtle p-4 md:p-8">
        <OrgTimezoneProvider timezone={organization.timezone}>{children}</OrgTimezoneProvider>
      </main>
    </div>
  );
}
