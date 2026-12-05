import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { listServiceTypes } from "@/lib/clients/queries";
import { listFinancialCategories } from "@/lib/finance/queries";
import { ServiceCategorySettingsClient } from "@/app/(app)/configuracoes/servicos/service-category-settings-client";

export default async function ServiceCategorySettingsPage() {
  const [serviceTypes, categories] = await Promise.all([
    listServiceTypes({ includeInactive: true }),
    listFinancialCategories({ kind: "REVENUE" }),
  ]);

  return (
    <div>
      <SettingsSubnav active="servicos" />
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Categoria financeira por serviço</h1>
        <p className="text-sm text-foreground-muted">
          Cada tipo de serviço tem uma categoria financeira padrão, usada para classificar a receita gerada
          por contrato na DRE. Nunca inferida pelo nome do serviço — defina aqui. Um contrato específico
          pode substituir essa categoria para um serviço vinculado a ele.
        </p>
      </div>
      <ServiceCategorySettingsClient initialServiceTypes={serviceTypes} categories={categories} />
    </div>
  );
}
