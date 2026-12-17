import Link from "next/link";
import { can } from "@/lib/auth/permissions";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { ContractSummaries } from "./contract-summaries";
import { listContracts, listContractsNeedingAttention } from "@/lib/contracts/queries";
import { ContractsList } from "./contracts-list";

export default async function ContratosPage({ searchParams }: { searchParams: Promise<{ clientId?: string }> }) {
  const { clientId } = await searchParams;
  const { profile } = await requirePageAccess("contracts.summary");
  if (!can(profile.role, "contracts.manage")) return <ContractSummaries />;

  // listContractsNeedingAttention() reusa os contratos já carregados em vez
  // de repetir as consultas de listContracts() (contracts + clients) uma
  // segunda vez na mesma requisição (auditoria de performance fase 2).
  const allContracts = await listContracts();
  const contracts = clientId ? allContracts.filter((c) => c.client_id === clientId) : allContracts;
  const attention = await listContractsNeedingAttention(contracts);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Contratos</h1>
          <p className="text-sm text-foreground-muted">
            Minutas, contratos em vigor e histórico por cliente.
          </p>
        </div>
      </div>

      {attention.length > 0 && (
        <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3">
          <p className="mb-1 text-xs font-semibold text-amber-800">
            {attention.length} contrato(s) precisam de atenção (vencidos ou vencendo em até 30 dias)
          </p>
          <ul className="space-y-0.5">
            {attention.map((contract) => (
              <li key={contract.id} className="text-xs text-amber-800">
                <Link href={`/contratos/${contract.id}`} className="underline underline-offset-2">
                  {contract.title}
                </Link>{" "}
                — {contract.client?.trade_name ?? "cliente"} ·{" "}
                {contract.attentionReason === "PAST_END_DATE" ? "venceu em" : "vence em"} {contract.ends_at}
              </li>
            ))}
          </ul>
        </div>
      )}

      <ContractsList initialContracts={contracts} />
    </div>
  );
}
