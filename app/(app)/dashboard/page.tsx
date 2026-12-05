import Link from "next/link";
import { Users, Megaphone, Handshake, AlertTriangle, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { AppError } from "@/lib/errors";
import { getDashboardOverview } from "@/lib/dashboard/queries";
import { formatBRCurrency, formatBRNumber } from "@/lib/meta-marketing/reports";

// Visão geral real (CLAUDE.md §16/briefing de revisão visual): cada card
// mostra um estado vazio explícito quando a contagem é zero — "sem dados"
// não é a mesma coisa que "zero" (nunca omitido silenciosamente).
export default async function DashboardPage() {
  let overview: Awaited<ReturnType<typeof getDashboardOverview>> | null = null;
  try {
    overview = await getDashboardOverview();
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
  }

  if (!overview) {
    return (
      <div>
        <h1 className="mb-6 text-xl font-semibold text-foreground">Visão geral</h1>
        <Card>
          <p className="text-sm text-danger">
            Não foi possível carregar a visão geral agora. Tente novamente em
            instantes.
          </p>
        </Card>
      </div>
    );
  }

  const {
    activeClientsCount,
    clientsByService,
    connectedAdAccountsCount,
    plannedBudgetByCurrency,
    openPipeline,
    activeTrafficAlertsCount,
  } = overview;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Visão geral</h1>
        <p className="text-sm text-foreground-secondary">
          Indicadores reais da operação — valores em branco significam que o
          módulo ainda não tem dados cadastrados.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Users}
          label="Clientes ativos"
          value={formatBRNumber(activeClientsCount)}
          href="/clientes"
        />
        <StatCard
          icon={Megaphone}
          label="Contas de anúncio conectadas"
          value={formatBRNumber(connectedAdAccountsCount)}
          href="/trafego-pago"
        />
        <StatCard
          icon={Handshake}
          label="Oportunidades em aberto"
          value={formatBRNumber(openPipeline.count)}
          href="/crm/pipeline"
        />
        <StatCard
          icon={AlertTriangle}
          label="Alertas de tráfego ativos"
          value={formatBRNumber(activeTrafficAlertsCount)}
          href="/trafego-pago"
          tone={activeTrafficAlertsCount > 0 ? "warning" : "default"}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-sm font-semibold text-foreground">
            Clientes por serviço contratado
          </h2>
          {clientsByService.length === 0 ? (
            <EmptyState message="Nenhum serviço contratado ativo cadastrado ainda." />
          ) : (
            <ul className="space-y-2">
              {clientsByService.map((service) => (
                <li
                  key={service.serviceTypeId}
                  className="flex items-center justify-between text-sm"
                >
                  <span className="text-foreground-secondary">
                    {service.serviceName}
                  </span>
                  <span className="font-medium text-foreground">
                    {formatBRNumber(service.count)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="mb-4 text-sm font-semibold text-foreground">
            Verba planejada (períodos ativos)
          </h2>
          {plannedBudgetByCurrency.length === 0 ? (
            <EmptyState
              message="Nenhum período de verba ativo. Configure um em Tráfego pago."
              href="/trafego-pago"
            />
          ) : (
            <ul className="space-y-2">
              {plannedBudgetByCurrency.map((row) => (
                <li
                  key={row.currency}
                  className="flex items-center justify-between text-sm"
                >
                  <span className="text-foreground-secondary">{row.currency}</span>
                  <span className="font-medium text-foreground">
                    {formatBRCurrency(row.total, row.currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-foreground-muted">
            Investimento realizado e verba restante ainda não são exibidos
            aqui — pendente de uma consulta consolidada entre contas e
            métricas diárias (ver docs/PROGRESS.md).
          </p>
        </Card>
      </div>

      <Card>
        <h2 className="mb-4 text-sm font-semibold text-foreground">
          Pipeline comercial aberto
        </h2>
        {openPipeline.count === 0 ? (
          <EmptyState
            message="Nenhuma oportunidade em aberto no pipeline."
            href="/crm/pipeline"
          />
        ) : (
          <p className="text-sm text-foreground-secondary">
            <span className="font-medium text-foreground">
              {formatBRNumber(openPipeline.count)}
            </span>{" "}
            oportunidade(s) somando{" "}
            <span className="font-medium text-foreground">
              {formatBRCurrency(openPipeline.totalEstimatedValue, "BRL")}
            </span>{" "}
            em valor estimado.
          </p>
        )}
      </Card>

      <Card>
        <h2 className="mb-4 text-sm font-semibold text-foreground">
          Atalhos
        </h2>
        <div className="flex flex-wrap gap-3">
          <ShortcutLink href="/clientes" label="Novo cliente" />
          <ShortcutLink href="/crm/pipeline" label="Nova oportunidade" />
          <ShortcutLink href="/trafego-pago" label="Configurar verba" />
        </div>
      </Card>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  href,
  tone = "default",
}: {
  icon: typeof Users;
  label: string;
  value: string;
  href: string;
  tone?: "default" | "warning";
}) {
  return (
    <Link href={href}>
      <Card className="flex items-start gap-3 transition-colors hover:border-accent">
        <span
          className={
            tone === "warning"
              ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-warning-subtle text-warning"
              : "flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent-subtle text-accent"
          }
        >
          <Icon size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-2xl font-semibold text-foreground">{value}</p>
          <p className="truncate text-xs text-foreground-secondary">{label}</p>
        </div>
      </Card>
    </Link>
  );
}

function EmptyState({ message, href }: { message: string; href?: string }) {
  return (
    <div className="rounded-md border border-dashed border-border-subtle p-4 text-sm text-foreground-muted">
      <p>{message}</p>
      {href && (
        <Link href={href} className="mt-2 inline-flex items-center gap-1 text-accent">
          Configurar
        </Link>
      )}
    </div>
  );
}

function ShortcutLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium text-foreground-secondary hover:border-accent hover:text-foreground"
    >
      <Plus size={14} aria-hidden="true" />
      {label}
    </Link>
  );
}
