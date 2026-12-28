import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { getClientById, listClientServices, listServiceTypes } from "@/lib/clients/queries";
import { listContractsByClient, listContractSummaries } from "@/lib/contracts/queries";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { can } from "@/lib/auth/permissions";
import { ClientFinancePanel } from "@/app/(app)/clientes/[id]/client-finance-panel";
import { listProductionTasks, computeProductionTaskIndicators } from "@/lib/production/queries";
import { listAdAccountsForClient } from "@/lib/meta-marketing/queries";
import { AppError } from "@/lib/errors";
import { EditClientButton } from "@/app/(app)/clientes/[id]/edit-client-button";
import { LifecyclePanel } from "@/app/(app)/clientes/[id]/lifecycle-panel";
import { InternalAccountToggle } from "@/app/(app)/clientes/[id]/internal-account-toggle";
import { ClientServicesSection } from "@/app/(app)/clientes/[id]/client-services-section";
import ClientTrafficDashboardPage from "@/app/(app)/trafego-pago/[clientId]/page";
import { ClientHubTabs, type ClientHubTab } from "@/app/(app)/clientes/[id]/client-hub-tabs";
import { AccountBudget } from "@/components/ad-budget/account-budget";
import { ProfileConfig } from "@/components/performance/profile-config";
import { IntelligenceConfig } from "@/components/notifications/intelligence-config";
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
  searchParams: Promise<{ aba?: string; accountId?: string; since?: string; until?: string; cfg?: string }>;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("pt-BR");
}


export default async function ClientPage({ params, searchParams }: ClientPageProps) {
  const { id } = await params;
  const { aba, ...trafficQuery } = await searchParams;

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

  const [services, serviceTypes, contracts, productionTasks, adAccounts] = await Promise.all([
    listClientServices(id),
    listServiceTypes({ includeInactive: true }),
    canManageContracts ? listContractsByClient(id) : canSeeContracts ? listContractSummaries(id) : [],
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
      content: !canFinance ? null : client.is_internal ? (
        <Card>
          <p className="text-sm text-foreground-secondary">
            Conta interna: fora das métricas comerciais (mensalidade, LTV, margem e inadimplência).
          </p>
          <Link href={`/financeiro/lancamentos?clientId=${client.id}&from=&to=`} className="text-sm text-accent hover:underline">
            Ver despesas vinculadas →
          </Link>
        </Card>
      ) : (
        <ClientFinancePanel clientId={client.id} relationshipStartedAt={client.relationship_started_at} />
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
    ...(showTraffic && can(profile.role, "traffic.write")
      ? [{ key: "verba", label: "Verba da conta", content: <AccountBudget clientId={client.id} /> } satisfies ClientHubTab]
      : []),
    ...(showTraffic && can(profile.role, "traffic.write")
      ? [{ key: "performance", label: "Inteligência de Performance", content: <ProfileConfig clientId={client.id} /> } satisfies ClientHubTab]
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

  // Ficha enxuta: só Visão geral, Tráfego pago (quando houver conta) e Documentos.
  // Serviços e acompanhamento ficam na visão geral; contratos, financeiro e agenda
  // vivem nos módulos centrais (links abaixo), cada um com filtro por cliente.
  const byKey = new Map(tabs.map((t) => [t.key, t]));
  const overview = byKey.get("visao-geral");
  const visible = (key: string) => (hidden.has(key) ? null : byKey.get(key)?.content ?? null);
  const finalTabs: ClientHubTab[] = [
    ...(overview
      ? [{
          key: "visao-geral",
          label: "Visão geral",
          content: (
            <div className="space-y-6">
              {overview.content}
              {visible("servicos")}
              {visible("relacionamento")}
              <Card>
                <h2 className="mb-2 text-sm font-semibold text-foreground">Em outros módulos</h2>
                <div className="flex flex-wrap gap-4 text-sm">
                  {canSeeContracts && <Link href={`/contratos?clientId=${client.id}`} className="text-accent hover:underline">Contratos →</Link>}
                  {canFinance && !client.is_internal && <Link href={`/financeiro/lancamentos?clientId=${client.id}&from=&to=`} className="text-accent hover:underline">Financeiro →</Link>}
                  <Link href={`/agenda?clientId=${client.id}`} className="text-accent hover:underline">Agenda →</Link>
                  <Link href={`/producao/${client.id}`} className="text-accent hover:underline">Produção →</Link>
                </div>
              </Card>
            </div>
          ),
        } satisfies ClientHubTab]
      : []),
    ...(showTraffic
      ? [{
          key: "trafego",
          label: "Tráfego pago",
          content: (
            <div className="space-y-6">
              <ClientTrafficDashboardPage embedded params={Promise.resolve({ clientId: client.id })} searchParams={Promise.resolve(trafficQuery)} />
              {byKey.get("verba")?.content}
              {byKey.get("performance")?.content}
            </div>
          ),
        } satisfies ClientHubTab]
      : []),
    ...(showTraffic && can(profile.role, "notifications.manage")
      ? [{ key: "notificacoes", label: "Notificações", content: <IntelligenceConfig clientId={client.id} /> } satisfies ClientHubTab]
      : []),
    ...(byKey.get("documentos") ? [byKey.get("documentos") as ClientHubTab] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-foreground">{client.trade_name}</h1>
          <p className="text-sm text-foreground-secondary">
            {client.is_internal ? "Conta interna · " : ""}
            {STATUS_LABEL[client.status]}
            {client.archived_at ? " · Arquivado" : ""}
            {client.relationship_ended_at ? ` · encerrado em ${client.relationship_ended_at.split("-").reverse().join("/")}` : ""}
            {client.segment ? ` · ${client.segment}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {can(profile.role, "clients.classify") && (
            <InternalAccountToggle clientId={client.id} isInternal={client.is_internal} />
          )}
          {canWrite && <EditClientButton client={client} />}
          {can(profile.role, "clients.classify") && (
            <LifecyclePanel clientId={client.id} status={client.status} archived={!!client.archived_at} />
          )}
        </div>
      </div>

      <ClientHubTabs key={aba ?? ""} initial={aba} tabs={finalTabs} />
    </div>
  );
}
