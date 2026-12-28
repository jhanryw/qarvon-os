import { redirect } from "next/navigation";
import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { IntelligenceConfig } from "@/components/notifications/intelligence-config";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { can } from "@/lib/auth/permissions";

export default async function NotificationSettingsPage() {
  const { profile } = await getTenantContext();
  if (!can(profile.role, "notifications.manage")) redirect("/dashboard");
  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold">Configurações</h1>
      <SettingsSubnav active="notificacoes" />
      <IntelligenceConfig />
    </div>
  );
}
