import { Card } from "@/components/ui/card";
import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { listProductionStages } from "@/lib/production/queries";
import { ProductionStageSettingsClient } from "@/app/(app)/configuracoes/producao/production-stage-settings-client";

export default async function ProductionStageSettingsPage() {
  let stages;
  let errorMessage: string | null = null;

  try {
    stages = await listProductionStages({ includeInactive: true });
  } catch {
    errorMessage = "Não foi possível carregar as etapas de produção agora. Tente novamente em instantes.";
  }

  return (
    <div>
      <SettingsSubnav active="producao" />
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Etapas de produção</h1>
        <p className="text-sm text-foreground-muted">
          Etapas do Kanban de produção, compartilhadas por todos os clientes.
          Crie, renomeie, reordene ou desative — a organização precisa manter
          sempre ao menos uma etapa ativa.
        </p>
      </div>

      {errorMessage ? (
        <Card>
          <p className="text-sm text-danger">{errorMessage}</p>
        </Card>
      ) : stages ? (
        <ProductionStageSettingsClient initialStages={stages} />
      ) : null}
    </div>
  );
}
