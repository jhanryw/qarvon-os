import Link from "next/link";
import { Card } from "@/components/ui/card";
import { AppError } from "@/lib/errors";
import { getClientById, type Client } from "@/lib/clients/queries";
import { getProductionBoard, listProductionStages, type ProductionBoard, type ProductionStage } from "@/lib/production/queries";
import { listOrganizationProfiles, type ProfileOption } from "@/lib/profiles/queries";
import { ProductionBoardClient } from "@/app/(app)/producao/[clientId]/production-board";
import { ClientProductionTabs } from "@/app/(app)/producao/[clientId]/client-tabs";
import { ProducaoSubnav } from "@/app/(app)/producao/producao-subnav";

export default async function ProducaoClientPage({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  const { clientId } = await params;

  let client: Client | null = null;
  let board: ProductionBoard | null = null;
  let stages: ProductionStage[] | null = null;
  let profiles: ProfileOption[] | null = null;
  let errorCode: AppError["code"] | null = null;

  try {
    [client, board, stages, profiles] = await Promise.all([
      getClientById(clientId),
      getProductionBoard(clientId),
      listProductionStages(),
      listOrganizationProfiles(),
    ]);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    errorCode = error.code;
  }

  if (!client || !board || !stages || !profiles) {
    return (
      <Card>
        <p className="text-sm text-danger">
          {errorCode === "NOT_FOUND"
            ? "Cliente não encontrado."
            : "Não foi possível carregar o Kanban de produção agora."}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <ProducaoSubnav active="clientes" />
      <div>
        <Link href="/producao" className="text-xs text-accent">
          ← Produção
        </Link>
        <h1 className="mt-1 text-xl font-semibold text-foreground">{client.trade_name}</h1>
        <p className="text-sm text-foreground-secondary">
          Kanban de produção de conteúdo. Aprovação continua manual, via
          WhatsApp.
        </p>
      </div>

      <ClientProductionTabs clientId={clientId} active="kanban" />

      <ProductionBoardClient
        clientId={clientId}
        board={board}
        stages={stages}
        profiles={profiles}
      />
    </div>
  );
}
