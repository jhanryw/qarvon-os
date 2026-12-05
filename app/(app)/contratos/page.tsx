import { listContracts } from "@/lib/contracts/queries";
import { ContractsList } from "./contracts-list";

export default async function ContratosPage() {
  const contracts = await listContracts();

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
      <ContractsList initialContracts={contracts} />
    </div>
  );
}
