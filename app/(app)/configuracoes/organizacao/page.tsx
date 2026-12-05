import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { OrganizationSettingsForm } from "@/app/(app)/configuracoes/organizacao/organization-settings-form";
import { getTenantContext } from "@/lib/auth/tenant-context";

export default async function OrganizationSettingsPage() {
  const { organization, profile } = await getTenantContext();

  return (
    <div>
      <SettingsSubnav active="organizacao" />
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-neutral-900">Organização</h1>
        <p className="text-sm text-neutral-500">
          Dados cadastrais da Qarvon usados nos contratos e na identificação do sistema.
        </p>
      </div>

      <OrganizationSettingsForm organization={organization} canEdit={profile.role === "ADMIN"} />
    </div>
  );
}
