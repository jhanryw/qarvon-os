import { listContractTemplates } from "@/lib/contracts/queries";
import { TemplatesList } from "./templates-list";

export default async function ContractTemplatesPage() {
  const templates = await listContractTemplates();

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Modelos de contrato</h1>
        <p className="text-sm text-foreground-muted">
          Cláusulas reutilizáveis com variáveis — editar aqui não altera contratos já gerados.
        </p>
      </div>
      <TemplatesList initialTemplates={templates} />
    </div>
  );
}
