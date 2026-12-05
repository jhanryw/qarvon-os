import { notFound } from "next/navigation";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { getClientById, listClientServices, listServiceTypes } from "@/lib/clients/queries";
import { listContractsByClient } from "@/lib/contracts/queries";
import { AppError } from "@/lib/errors";
import { EditClientButton } from "@/app/(app)/clientes/[id]/edit-client-button";
import { ClientServicesSection } from "@/app/(app)/clientes/[id]/client-services-section";
import type { Client } from "@/lib/clients/queries";
import type { ContractStatus } from "@/lib/contracts/queries";

const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  DRAFT: "Minuta",
  ACTIVE: "Em vigor",
  EXPIRED: "Vencido",
  TERMINATED: "Rescindido",
};

const STATUS_LABEL: Record<Client["status"], string> = {
  ACTIVE: "Ativo",
  PAUSED: "Pausado",
  CHURNED: "Encerrado",
};

interface ClientPageProps {
  params: Promise<{ id: string }>;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("pt-BR");
}

export default async function ClientPage({ params }: ClientPageProps) {
  const { id } = await params;

  let client: Client;
  try {
    client = await getClientById(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const [services, serviceTypes, contracts] = await Promise.all([
    listClientServices(id),
    listServiceTypes({ includeInactive: true }),
    listContractsByClient(id),
  ]);

  // Histórico mínimo, derivado de dados que já existem (cadastro do
  // cliente + contratação de cada serviço) — sem tabela de eventos nova
  // nesta fase (docs/PROGRESS.md: pendência registrada, não aproximação
  // silenciosa).
  const historyEvents = [
    {
      at: client.created_at,
      label: `Cliente cadastrado`,
    },
    ...services.map((service) => ({
      at: service.created_at,
      label: `Serviço contratado`,
    })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">
            {client.trade_name}
          </h1>
          <p className="text-sm text-foreground-secondary">
            {STATUS_LABEL[client.status]}
            {client.segment ? ` · ${client.segment}` : ""}
          </p>
        </div>
        <EditClientButton client={client} />
      </div>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Visão geral
        </h2>
        <Card className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-foreground-muted">Serviços ativos</p>
            <p className="font-medium text-foreground">
              {services.filter((service) => service.active).length}
            </p>
          </div>
          <div>
            <p className="text-foreground-muted">Início do relacionamento</p>
            <p className="font-medium text-foreground">
              {formatDate(client.relationship_started_at)}
            </p>
          </div>
          <div>
            <p className="text-foreground-muted">WhatsApp</p>
            <p className="font-medium text-foreground">
              {client.whatsapp ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-foreground-muted">E-mail</p>
            <p className="font-medium text-foreground">
              {client.email ?? "—"}
            </p>
          </div>
        </Card>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Dados cadastrais
        </h2>
        <Card className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-foreground-muted">Razão social</p>
            <p className="text-foreground">{client.legal_name ?? "—"}</p>
          </div>
          <div>
            <p className="text-foreground-muted">CPF/CNPJ</p>
            <p className="text-foreground">{client.tax_id ?? "—"}</p>
          </div>
          <div>
            <p className="text-foreground-muted">Endereço</p>
            <p className="text-foreground">{client.address ?? "—"}</p>
          </div>
          <div>
            <p className="text-foreground-muted">Instagram</p>
            <p className="text-foreground">{client.instagram ?? "—"}</p>
          </div>
          <div>
            <p className="text-foreground-muted">Site</p>
            <p className="text-foreground">{client.website ?? "—"}</p>
          </div>
          {client.briefing && (
            <div className="col-span-full">
              <p className="text-foreground-muted">Briefing</p>
              <p className="whitespace-pre-wrap text-foreground">
                {client.briefing}
              </p>
            </div>
          )}
          {client.notes && (
            <div className="col-span-full">
              <p className="text-foreground-muted">Observações</p>
              <p className="whitespace-pre-wrap text-foreground">
                {client.notes}
              </p>
            </div>
          )}
        </Card>
      </section>

      <ClientServicesSection
        clientId={client.id}
        services={services}
        serviceTypes={serviceTypes}
      />

      <section>
        <h2 className="mb-3 text-sm font-semibold text-foreground">Contratos</h2>
        <Card>
          {contracts.length === 0 ? (
            <p className="text-sm text-foreground-secondary">Nenhum contrato registrado ainda.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {contracts.map((contract) => (
                <li
                  key={contract.id}
                  className="flex justify-between border-b border-border-subtle pb-2 last:border-0 last:pb-0"
                >
                  <Link href={`/contratos/${contract.id}`} className="text-foreground hover:underline">
                    {contract.title}
                  </Link>
                  <span className="text-foreground-muted">{CONTRACT_STATUS_LABEL[contract.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-foreground">Acessos</h2>
        <Card>
          <p className="text-sm text-foreground-secondary">
            Ainda não implementado — requer definir o armazenamento seguro
            de credenciais de terceiros antes de expor um campo na UI
            (docs/SECURITY.md §4). Não é uma aproximação: nenhum dado de
            acesso é mostrado aqui até essa decisão.
          </p>
        </Card>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Histórico
        </h2>
        <Card>
          <ul className="space-y-2 text-sm">
            {historyEvents.map((event, index) => (
              <li
                key={index}
                className="flex justify-between border-b border-border-subtle pb-2 last:border-0 last:pb-0"
              >
                <span className="text-foreground">{event.label}</span>
                <span className="text-foreground-muted">
                  {formatDate(event.at)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}
