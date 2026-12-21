"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DeleteRecordButton } from "@/components/ui/delete-record-button";
import { Sheet } from "@/components/ui/sheet";
import { NewClientServiceForm } from "@/app/(app)/clientes/[id]/new-client-service-form";
import { changeClientServiceAmountAction, endClientServiceAction } from "@/lib/clients/actions";
import type { ClientService, ServiceType } from "@/lib/clients/queries";

interface ClientServicesSectionProps {
  clientId: string;
  services: ClientService[];
  serviceTypes: ServiceType[];
}

const BILLING_LABEL: Record<ClientService["billing_type"], string> = {
  ONE_TIME: "Pagamento único",
  RECURRING: "Recorrente",
};

function formatCurrency(amount: number): string {
  return amount.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function ClientServicesSection({
  clientId,
  services,
  serviceTypes,
}: ClientServicesSectionProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const serviceTypeNameById = new Map(
    serviceTypes.map((type) => [type.id, type.name]),
  );

  async function manage(service: ClientService, kind: "end" | "amount") {
    const label = serviceTypeNameById.get(service.service_type_id) ?? "serviço";
    const date = window.prompt(kind === "end" ? `Encerrar "${label}" em qual data? (AAAA-MM-DD)` : `Novo valor de "${label}" vale a partir de qual data? (AAAA-MM-DD)`, new Date().toISOString().slice(0, 10));
    if (!date) return;
    let result;
    if (kind === "end") {
      const reason = window.prompt("Motivo (opcional)") ?? null;
      result = await endClientServiceAction({ serviceId: service.id, effectiveOn: date, reason });
    } else {
      const raw = window.prompt(`Valor atual: ${formatCurrency(service.amount)}. Novo valor (R$):`);
      if (!raw) return;
      const reason = window.prompt("Motivo do reajuste (opcional)") ?? null;
      result = await changeClientServiceAmountAction({ serviceId: service.id, newAmount: Number(raw.replace(",", ".")), effectiveOn: date, reason });
    }
    if (result.status === "error") window.alert(result.message ?? "Não foi possível alterar.");
    else router.refresh();
  }

  function handleSuccess() {
    setOpen(false);
    router.refresh();
  }

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Serviços</h2>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Adicionar serviço
        </Button>
      </div>

      <p className="mb-2 text-xs text-foreground-muted">Alterar valor cria uma nova condição a partir da data (o histórico não é sobrescrito). Cobranças já geradas e contratos assinados não mudam: registre aditivo em Contratos quando necessário.</p>
      {services.length === 0 ? (
        <Card>
          <p className="text-sm text-foreground-secondary">
            Nenhum serviço contratado ainda.
          </p>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-background-subtle text-left text-xs font-medium uppercase tracking-wide text-foreground-muted">
                <th className="px-3 py-2">Serviço</th>
                <th className="px-3 py-2">Cobrança</th>
                <th className="px-3 py-2">Valor</th>
                <th className="px-3 py-2">Vigência</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {services.map((service) => (
                <tr
                  key={service.id}
                  className="border-b border-border-subtle last:border-0"
                >
                  <td className="px-3 py-2 text-foreground">
                    {serviceTypeNameById.get(service.service_type_id) ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-foreground-secondary">
                    {BILLING_LABEL[service.billing_type]}
                    {service.recurrence ? ` — ${service.recurrence}` : ""}
                  </td>
                  <td className="px-3 py-2 text-foreground-secondary">
                    {formatCurrency(service.amount)}
                  </td>
                  <td className="px-3 py-2 text-foreground-secondary">
                    {service.starts_at ?? "—"}
                    {service.ends_at ? ` até ${service.ends_at}` : ""}
                  </td>
                  <td className="px-3 py-2 text-right text-xs">
                    <DeleteRecordButton entity="client_service" id={service.id} label="Excluir" variant="ghost" />
                    {(!service.ends_at || service.active) && (
                      <>
                        <button type="button" className="mr-3 text-accent hover:underline" onClick={() => manage(service, "amount")}>Alterar valor</button>
                        <button type="button" className="text-accent hover:underline" onClick={() => manage(service, "end")}>Encerrar</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Adicionar serviço"
      >
        <NewClientServiceForm
          clientId={clientId}
          serviceTypes={serviceTypes}
          onSuccess={handleSuccess}
          onCancel={() => setOpen(false)}
        />
      </Sheet>
    </section>
  );
}
