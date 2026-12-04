"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { NewClientServiceForm } from "@/app/(app)/clientes/[id]/new-client-service-form";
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
