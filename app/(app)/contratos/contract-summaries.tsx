import { Card } from "@/components/ui/card";
import { listContractSummaries } from "@/lib/contracts/queries";

const STATUS_LABEL = { DRAFT: "Minuta", ACTIVE: "Em vigor", EXPIRED: "Vencido", TERMINATED: "Rescindido" };

function money(value: string | null): string {
  return value === null ? "—" : Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function date(value: string | null): string {
  return value ? value.split("-").reverse().join("/") : "—";
}

// Visão comercial: somente leitura, sem texto, anexos ou condições.
export async function ContractSummaries() {
  const contracts = await listContractSummaries();
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-6 text-xl font-semibold text-foreground">Contratos</h1>
      <Card>
        {contracts.length === 0 ? (
          <p className="text-sm text-foreground-secondary">Nenhum contrato registrado.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {contracts.map((c) => (
              <li key={c.id} className="flex justify-between gap-4 border-b border-border-subtle pb-2 last:border-0">
                <span className="text-foreground">
                  {c.client_name} · {c.title}
                </span>
                <span className="text-foreground-muted">
                  {STATUS_LABEL[c.status]} · {date(c.starts_at)} a {date(c.ends_at)} ·{" "}
                  {c.billing_type === "RECURRING" ? `${money(c.monthly_value)}/mês` : money(c.total_value)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
