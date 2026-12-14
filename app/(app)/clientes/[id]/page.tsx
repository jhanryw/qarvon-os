import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { getClientById, listClientServices, listServiceTypes } from "@/lib/clients/queries";
import { listContractsByClient, listContractSummaries } from "@/lib/contracts/queries";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { can } from "@/lib/auth/permissions";
import { listReceivables, listPayables } from "@/lib/finance/queries";
import { listProductionTasks, computeProductionTaskIndicators } from "@/lib/production/queries";
import { listAdAccountsForClient } from "@/lib/meta-marketing/queries";
import { AppError } from "@/lib/errors";
import { EditClientButton } from "@/app/(app)/clientes/[id]/edit-client-button";
import { DeleteClientButton } from "@/app/(app)/clientes/[id]/delete-client-button";
import { InternalAccountToggle } from "@/app/(app)/clientes/[id]/internal-account-toggle";
import { ClientServicesSection } from "@/app/(app)/clientes/[id]/client-services-section";
import { ClientHubTabs, type ClientHubTab } from "@/app/(app)/clientes/[id]/client-hub-tabs";
import { ClientRelationshipPanel } from "@/app/(app)/clientes/[id]/client-relationship-panel";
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

function formatMoney(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default async function ClientPage({ params }: ClientPageProps) {
  const { id } = await params;

  const { profile, organization } = await getTenantContext();
  const canFinance = can(profile.role, "finance");
  const canManageContracts = can(profile.role, "contracts.manage");
  const canSeeContracts = can(profile.role, "contracts.summary");
  const canWrite = can(profile.role, "clients.write");

  let client: Client;
  try {
    client = await getClientById(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  const [services, serviceTypes, contracts, receivables, payables, productionTasks, adAccounts] = await Promise.all([
    listClientServices(id),
    listServiceTypes({ includeInactive: true }),
    canManageContracts ? listContractsByClient(id) : canSeeContracts ? listContractSummaries(id) : [],
    canFinance ? listReceivables({ clientId: id }) : [],
    // Antes: listPayables() sem filtro buscava TODAS as contas a pagar da
    // organização (ilimitado, qualquer status) só para filtrar em JS a 1
    // cliente — auditoria de performance fase 2. Agora filtra client_id no
    // banco (índice payables_org_client_idx já existente).
    canFinance ? listPayables({ clientId: id }) : [],
    listProductionTasks({ clientId: id }),
    listAdAccountsForClient(id),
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

  const productionIndicators = computeProductionTaskIndicators(productionTasks, dateInTimezone(organization.timezone));
  const openReceivables = receivables.filter((r) => r.status !== "CANCELLED");
  const openPayables = payables.filter((p) => p.status !== "CANCELLED");

  // "Exiba somente módulos relevantes para os serviços do cliente"
  // (briefing) — Produção e Tráfego pago só aparecem quando há dado real
  // ligado ao cliente (tarefa de produção ou conta de anúncio), não por
  // inferência do nome do serviço contratado.
  const showProduction = productionTasks.length > 0;
  const showTraffic = adAccounts.length > 0;

  const tabs: ClientHubTab[] = [
    {
      key: "visao-geral",
      label: "Visão geral",
      content: (
        <div className="space-y-6">
          <Card className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <p className="text-foreground-muted">Serviços ativos</p>
              <p className="font-medium text-foreground">{services.filter((s) => s.active).length}</p>
            </div>
            <div>
              <p className="text-foreground-muted">Início do relacionamento</p>
              <p className="font-medium text-foreground">{formatDate(client.relationship_started_at)}</p>
            </div>
            <div>
              <p className="text-foreground-muted">WhatsApp</p>
              <p className="font-medium text-foreground">{client.whatsapp ?? "—"}</p>
            </div>
            <div>
              <p className="text-foreground-muted">E-mail</p>
              <p className="font-medium text-foreground">{client.email ?? "—"}</p>
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-semibold text-foreground">Dados cadastrais</h2>
            <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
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
              {client.briefing && (
                <div className="col-span-full">
                  <p className="text-foreground-muted">Briefing</p>
                  <p className="whitespace-pre-wrap text-foreground">{client.briefing}</p>
                </div>
              )}
              {client.notes && (
                <div className="col-span-full">
                  <p className="text-foreground-muted">Observações</p>
                  <p className="whitespace-pre-wrap text-foreground">{client.notes}</p>
                </div>
              )}
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-semibold text-foreground">Histórico</h2>
            <ul className="space-y-2 text-sm">
              {historyEvents.map((event, index) => (
                <li key={index} className="flex justify-between border-b border-border-subtle pb-2 last:border-0 last:pb-0">
                  <span className="text-foreground">{event.label}</span>
                  <span className="text-foreground-muted">{formatDate(event.at)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ),
    },
    {
      key: "servicos",
      label: "Serviços contratados",
      content: <ClientServicesSection clientId={client.id} services={services} serviceTypes={serviceTypes} />,
    },
    {
      key: "contratos",
      label: "Contratos",
      content: (
        <Card>
          {contracts.length === 0 ? (
            <p className="text-sm text-foreground-secondary">Nenhum contrato registrado ainda.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {contracts.map((contract) => (
                <li key={contract.id} className="flex justify-between border-b border-border-subtle pb-2 last:border-0 last:pb-0">
                  {canManageContracts ? (
                    <Link href={`/contratos/${contract.id}`} className="text-foreground hover:underline">
                      {contract.title}
                    </Link>
                  ) : (
                    <span className="text-foreground">{contract.title}</span>
                  )}
                  <span className="text-foreground-muted">{CONTRACT_STATUS_LABEL[contract.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ),
    },
    {
      key: "financeiro",
      label: "Financeiro",
      content: (
        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 text-sm font-semibold text-foreground">Contas a receber</h2>
            {openReceivables.length === 0 ? (
              <p className="text-sm text-foreground-secondary">Nenhuma conta a receber registrada.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {openReceivables.map((r) => (
                  <li key={r.id} className="flex justify-between border-b border-border-subtle pb-2 last:border-0 last:pb-0">
                    <Link href={`/financeiro/receber/${r.id}`} className="text-foreground hover:underline">
                      Vencimento {formatDate(r.due_date)}
                    </Link>
                    <span className="text-foreground-muted">{formatMoney(Number(r.amount))} · {r.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <h2 className="mb-3 text-sm font-semibold text-foreground">Contas a pagar associadas</h2>
            {openPayables.length === 0 ? (
              <p className="text-sm text-foreground-secondary">Nenhuma conta a pagar associada a este cliente.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {openPayables.map((p) => (
                  <li key={p.id} className="flex justify-between border-b border-border-subtle pb-2 last:border-0 last:pb-0">
                    <span className="text-foreground">Vencimento {formatDate(p.due_date)}</span>
                    <span className="text-foreground-muted">{formatMoney(Number(p.amount))} · {p.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Link href="/financeiro" className="text-sm text-accent hover:underline">
            Ver Financeiro completo →
          </Link>
        </div>
      ),
    },
    ...(showProduction
      ? [
          {
            key: "producao",
            label: "Produção",
            content: (
              <Card>
                <div className="mb-3 grid grid-cols-3 gap-4 text-sm">
                  <div>
                    <p className="text-foreground-muted">Pendentes</p>
                    <p className="font-medium text-foreground">{productionIndicators.pending}</p>
                  </div>
                  <div>
                    <p className="text-foreground-muted">Atrasadas</p>
                    <p className="font-medium text-foreground">{productionIndicators.overdue}</p>
                  </div>
                  <div>
                    <p className="text-foreground-muted">Concluídas</p>
                    <p className="font-medium text-foreground">{productionIndicators.completed}</p>
                  </div>
                </div>
                <Link href={`/producao/${client.id}`} className="text-sm text-accent hover:underline">
                  Ver quadro de produção →
                </Link>
              </Card>
            ),
          } satisfies ClientHubTab,
        ]
      : []),
    ...(showTraffic
      ? [
          {
            key: "trafego",
            label: "Tráfego pago",
            content: (
              <Card>
                <p className="mb-3 text-sm text-foreground-secondary">
                  {adAccounts.length} conta(s) de anúncio conectada(s).
                </p>
                <Link href={`/trafego-pago/${client.id}`} className="text-sm text-accent hover:underline">
                  Ver painel de tráfego pago →
                </Link>
              </Card>
            ),
          } satisfies ClientHubTab,
        ]
      : []),
    {
      key: "agenda",
      label: "Agenda",
      content: (
        <Card>
          <p className="mb-3 text-sm text-foreground-secondary">
            Compromissos e reuniões deste cliente ficam na agenda geral.
          </p>
          <Link href="/agenda" className="text-sm text-accent hover:underline">
            Ver agenda →
          </Link>
        </Card>
      ),
    },
    {
      key: "relacionamento",
      label: "Relacionamento",
      content: (
        <ClientRelationshipPanel clientId={client.id} initialFollowUpFrequencyDays={client.follow_up_frequency_days} />
      ),
    },
    {
      key: "documentos",
      label: "Documentos e links",
      content: (
        <Card>
          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-foreground-muted">Instagram</p>
              <p className="text-foreground">{client.instagram ?? "—"}</p>
            </div>
            <div>
              <p className="text-foreground-muted">Site</p>
              <p className="text-foreground">{client.website ?? "—"}</p>
            </div>
            <div className="col-span-full">
              <p className="mb-1 text-foreground-muted">Links de drive</p>
              {client.drive_links.length === 0 ? (
                <p className="text-foreground-secondary">Nenhum link cadastrado.</p>
              ) : (
                <ul className="space-y-1">
                  {client.drive_links.map((link) => (
                    <li key={link}>
                      <a href={link} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                        {link}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <p className="mt-4 text-xs text-foreground-muted">
            Acessos/credenciais de terceiros ainda não implementados — requer definir o armazenamento seguro antes de
            expor um campo na UI (docs/SECURITY.md §4).
          </p>
        </Card>
      ),
    },
  ];

  const hidden = new Set([
    ...(canWrite ? [] : ["servicos", "relacionamento"]),
    ...(canSeeContracts ? [] : ["contratos"]),
    ...(canFinance ? [] : ["financeiro"]),
    ...(client.is_internal ? ["servicos", "contratos"] : []),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">{client.trade_name}</h1>
          <p className="text-sm text-foreground-secondary">
            {client.is_internal ? "Conta interna · " : ""}
            {STATUS_LABEL[client.status]}
            {client.segment ? ` · ${client.segment}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {can(profile.role, "clients.classify") && (
            <InternalAccountToggle clientId={client.id} isInternal={client.is_internal} />
          )}
          {canWrite && <EditClientButton client={client} />}
          {canWrite && <DeleteClientButton client={client} />}
        </div>
      </div>

      <ClientHubTabs tabs={tabs.filter((tab) => !hidden.has(tab.key))} />
    </div>
  );
}
