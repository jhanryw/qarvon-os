import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { CrmSubnav } from "@/app/(app)/crm/crm-subnav";
import { getPipelineBoard, listLostReasons } from "@/lib/pipeline/queries";
import { listServiceTypes } from "@/lib/clients/queries";
import { AppError, logSupabaseError } from "@/lib/errors";
import { PipelineBoardClient } from "@/app/(app)/crm/pipeline/pipeline-board";
import type { PipelineBoard } from "@/lib/pipeline/queries";

// Kanban — entrada principal do CRM (era inacessível pelo sidebar até
// esta entrega). Carrega o board inteiro server-side (poucas queries, ver
// getPipelineBoard) e entrega para o client component cuidar de
// drag-and-drop/otimismo/modais.
export default async function PipelinePage() {
  let board: PipelineBoard | null = null;
  let loadErrorMessage: string | null = null;

  try {
    board = await getPipelineBoard();
  } catch (error) {
    if (!(error instanceof AppError)) throw error;

    // Sessão inválida/sem acesso não é "erro de infraestrutura" — achado
    // ao diagnosticar o erro real em produção: antes desta correção, os
    // dois casos caíam no mesmo catch-all genérico abaixo, escondendo uma
    // sessão expirada atrás de uma mensagem que parecia falha de banco.
    if (error.code === "UNAUTHENTICATED") redirect("/login");
    if (error.code === "NO_ACCESS") redirect("/sem-acesso");

    if (error.code === "NO_DEFAULT_PIPELINE") {
      loadErrorMessage = "Nenhum pipeline configurado para esta organização ainda.";
    } else {
      // Exceção real nunca escondida: o Postgrest/Postgres error
      // (code/message/details/hint) já foi logado no ponto exato da falha
      // (lib/pipeline/queries.ts, via logSupabaseError) — aqui logamos de
      // novo o nível do AppError (code + cause) para amarrar os dois no
      // mesmo lugar dos logs do servidor.
      logSupabaseError("pipeline.page:getPipelineBoard", error.cause ?? { message: error.message });
      loadErrorMessage = "Não foi possível carregar o pipeline agora. Tente novamente em instantes.";
    }
  }

  const lostReasons = board ? await listLostReasons() : [];
  const serviceTypes = board ? await listServiceTypes({ includeInactive: false }) : [];

  return (
    <div>
      <CrmSubnav active="pipeline" />

      <div className="mb-6">
        <h1 className="text-xl font-semibold text-neutral-900">Pipeline</h1>
        <p className="text-sm text-neutral-500">
          Acompanhe os leads do funil comercial, da entrada até o fechamento.
        </p>
      </div>

      {loadErrorMessage ? (
        <Card>
          <p className="text-sm text-red-700">{loadErrorMessage}</p>
        </Card>
      ) : board ? (
        <PipelineBoardClient board={board} lostReasons={lostReasons} serviceTypes={serviceTypes} />
      ) : null}
    </div>
  );
}
