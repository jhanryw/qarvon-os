// Apresentação do Cockpit: só recebe o snapshot pronto (sem I/O nem estado).
import { PortfolioPanel } from "@/components/finance/portfolio-panel";
import Link from "next/link";
import type { ReactNode } from "react";
import { AlertOctagon, AlertTriangle, Info } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils/cn";
import { buildBriefing, PERIODS, variation, type PeriodKey } from "@/lib/cockpit/logic";
import {
  GOAL_METRICS,
  type CockpitSnapshot,
  type GoalProgress,
  type Indicator,
  type IndicatorStatus,
  type MonthPoint,
  type Priority,
  type Unit,
} from "@/lib/cockpit/types";

export function formatValue(value: number, unit: Unit, currency = "BRL"): string {
  if (unit === "percent") return value.toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 });
  if (unit === "money") return value.toLocaleString("pt-BR", { style: "currency", currency });
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

const formatDay = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

const STATUS: Record<IndicatorStatus, { label: string; className: string }> = {
  OK: { label: "OK", className: "bg-success-subtle text-success" },
  PARTIAL: { label: "Parcial", className: "bg-warning-subtle text-warning" },
  STALE: { label: "Desatualizado", className: "bg-warning-subtle text-warning" },
  UNAVAILABLE: { label: "Indisponível", className: "bg-background-subtle text-foreground-secondary" },
};

function Badge({ status }: { status: IndicatorStatus }) {
  return (
    <span className={cn("shrink-0 rounded-sm px-1.5 text-xs font-medium", STATUS[status].className)}>
      {STATUS[status].label}
    </span>
  );
}

function IndicatorCell({ indicator, timezone }: { indicator: Indicator; timezone: string }) {
  const change = variation(indicator);
  const favorable = change !== null && change > 0 === (indicator.higherIsBetter !== false);
  const updated = indicator.updatedAt
    ? new Date(indicator.updatedAt).toLocaleString("pt-BR", { timeZone: timezone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "sem coleta";
  return (
    <div className="min-w-0 flex-[1_1_9.5rem] bg-surface p-3">
      <div className="flex items-start justify-between gap-1">
        <Link href={indicator.href ?? "#"} className="text-xs font-medium text-foreground-secondary hover:underline">
          {indicator.label}
        </Link>
        {indicator.status !== "OK" && <Badge status={indicator.status} />}
      </div>
      {indicator.value === null ? (
        <p className="mt-1 text-xs text-foreground-muted">{indicator.reason}</p>
      ) : (
        <>
          <p className="mt-1 truncate text-xl font-semibold text-foreground">
            {formatValue(indicator.value, indicator.unit, indicator.currency)}
          </p>
          {change !== null && change !== 0 && (
            <p className={cn("text-xs", favorable ? "text-success" : "text-danger")}>
              {change > 0 ? "▲" : "▼"} {formatValue(Math.abs(change), "percent")} vs. anterior
            </p>
          )}
        </>
      )}
      <details className="mt-1 text-xs text-foreground-muted">
        <summary className="cursor-pointer select-none">detalhes</summary>
        <p className="mt-1">{indicator.definition}</p>
        {indicator.value !== null && indicator.reason && <p className="mt-1">{indicator.reason}</p>}
        <p className="mt-1">
          {indicator.source} · {indicator.period} · atualizado: {updated}
        </p>
      </details>
    </div>
  );
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SERIES = [
  { key: "received", label: "Recebido", color: "#008f72" },
  { key: "paid", label: "Pago", color: "#6d5bd0" },
] as const;

// Barras agrupadas, um único eixo (caixa realizado dos últimos 6 meses).
function CashHistory({ history }: { history: MonthPoint[] }) {
  const max = Math.max(0, ...history.flatMap((p) => [p.received ?? 0, p.paid ?? 0]));
  const label = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]}/${month.slice(2, 4)}`;
  const show = (value: number | null) => (value === null ? "indisponível" : formatValue(value, "money"));
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Recebido × pago, 6 meses</h3>
        <ul className="flex gap-3 text-xs text-foreground-secondary">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      </div>
      {max === 0 ? (
        <p className="mt-3 text-sm text-foreground-muted">Sem movimentação registrada no período.</p>
      ) : (
        <div className="mt-2">
          <p className="text-xs text-foreground-muted">máx. {formatValue(max, "money")}</p>
          <div className="flex h-36 items-end gap-2 border-b border-border">
            {history.map((point) => (
              <div key={point.month} tabIndex={0} className="group relative flex h-full flex-1 items-end justify-center gap-0.5 outline-offset-2">
                {SERIES.map((s) => (
                  <span
                    key={s.key}
                    className="w-full max-w-5 rounded-t-sm"
                    style={{ height: `${((point[s.key] ?? 0) / max) * 100}%`, background: s.color }}
                  />
                ))}
                <span className="pointer-events-none absolute bottom-full z-10 hidden whitespace-nowrap rounded-md border border-border bg-surface px-2 py-1 text-xs shadow-md group-hover:block group-focus:block">
                  {label(point.month)} · Recebido {show(point.received)} · Pago {show(point.paid)}
                </span>
              </div>
            ))}
          </div>
          <div className="flex gap-2 text-center text-xs text-foreground-muted">
            {history.map((p) => (
              <span key={p.month} className="flex-1">{label(p.month)}</span>
            ))}
          </div>
        </div>
      )}
      <details className="mt-2 text-xs text-foreground-secondary">
        <summary className="cursor-pointer">Ver em tabela</summary>
        <table className="mt-1 w-full text-right">
          <thead>
            <tr><th className="text-left">Mês</th><th>Recebido</th><th>Pago</th></tr>
          </thead>
          <tbody>
            {history.map((p) => (
              <tr key={p.month}><td className="text-left">{label(p.month)}</td><td>{show(p.received)}</td><td>{show(p.paid)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </Card>
  );
}

const PRIORITY: Record<Priority, { label: string; className: string; Icon: typeof Info }> = {
  CRITICAL: { label: "Crítico", className: "text-danger", Icon: AlertOctagon },
  HIGH: { label: "Alto", className: "text-warning", Icon: AlertTriangle },
  MEDIUM: { label: "Médio", className: "text-foreground-secondary", Icon: Info },
};

const VISIBLE_ALERTS = 6;

function Attention({ items }: { items: CockpitSnapshot["attention"] }) {
  const row = (item: CockpitSnapshot["attention"][number], index: number) => {
    const { label, className, Icon } = PRIORITY[item.priority];
    return (
      <li key={index}>
        <Link href={item.href} className="flex items-start gap-2 py-2 hover:bg-surface-hover">
          <Icon size={14} className={cn("mt-0.5 shrink-0", className)} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-foreground">{item.title}</span>
            <span className="block text-xs text-foreground-secondary">{item.origin} · {item.evidence}</span>
          </span>
          <span className={cn("shrink-0 text-xs font-medium", className)}>{label}</span>
        </Link>
      </li>
    );
  };
  return (
    <Card>
      <h2 className="text-lg font-semibold">Central de atenção ({items.length})</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-foreground-muted">Nenhuma situação pelas regras atuais.</p>
      ) : (
        <>
          <ul className="mt-1 divide-y divide-border-subtle">{items.slice(0, VISIBLE_ALERTS).map(row)}</ul>
          {items.length > VISIBLE_ALERTS && (
            <details>
              <summary className="cursor-pointer text-xs text-foreground-secondary">Ver mais {items.length - VISIBLE_ALERTS}</summary>
              <ul className="divide-y divide-border-subtle">{items.slice(VISIBLE_ALERTS).map(row)}</ul>
            </details>
          )}
        </>
      )}
    </Card>
  );
}

const GOAL_STATE: Record<GoalProgress["state"], string> = {
  ATTAINED: "Atingida",
  IN_PROGRESS: "Em andamento",
  MISSED: "Não atingida",
  NOT_STARTED: "Não iniciada",
  UNKNOWN: "Sem dado",
};

export function Goals({ goals, actions }: { goals: CockpitSnapshot["goals"]; actions?: (id: string) => ReactNode }) {
  if (goals === null) return <p className="text-sm text-foreground-muted">Metas indisponíveis: não foi possível consultar.</p>;
  if (!goals.length) return <p className="text-sm text-foreground-muted">Nenhuma meta cadastrada.</p>;
  return (
    <ul className="divide-y divide-border-subtle">
      {goals.map((goal) => {
        const { label, unit } = GOAL_METRICS[goal.metric];
        return (
          <li key={goal.id} className="py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="text-sm font-medium">
                {label}{" "}
                <span className="font-normal text-foreground-muted">
                  {formatDay(goal.startsOn)}–{formatDay(goal.endsOn)} · {goal.ownerName}
                </span>
              </p>
              <p className="text-xs text-foreground-secondary">{GOAL_STATE[goal.state]}</p>
            </div>
            <div className="mt-1 h-1.5 rounded-sm bg-background-subtle">
              <div className="h-full rounded-sm bg-accent-strong" style={{ width: `${Math.min(goal.percent ?? 0, 1) * 100}%` }} />
            </div>
            <p className="mt-1 text-xs text-foreground-secondary">
              {goal.actual === null ? (goal.reason ?? "Realizado indisponível") : `${formatValue(goal.actual, unit)} de ${formatValue(goal.target, unit)}`}
              {goal.percent !== null && ` · ${formatValue(goal.percent, "percent")}`}
              {goal.gap ? ` · faltam ${formatValue(goal.gap, unit)}` : ""}
              {goal.projection !== null && ` · no ritmo observado: ${formatValue(goal.projection, unit)} (estimativa)`}
              {goal.status === "PARTIAL" && " · dado parcial"}
            </p>
            {actions?.(goal.id)}
          </li>
        );
      })}
    </ul>
  );
}

interface CockpitViewProps {
  snapshot: CockpitSnapshot;
  period: PeriodKey;
  timezone: string;
  goalActions?: (id: string) => ReactNode;
  goalForm?: ReactNode;
}

export function CockpitView({ snapshot, period, timezone, goalActions, goalForm }: CockpitViewProps) {
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Executive Cockpit</h1>
          <p className="text-xs text-foreground-muted">
            Qarvon · {formatDay(snapshot.period.from)} a {formatDay(snapshot.period.to)}
          </p>
        </div>
        <nav aria-label="Período" className="flex gap-1">
          {(["mes", "7", "30", "90"] as const).map((key) => (
            <Link
              key={key}
              href={`/cockpit?periodo=${key}`}
              aria-current={key === period ? "page" : undefined}
              className={cn(
                "rounded-md border px-2 py-1 text-sm",
                key === period ? "border-accent-strong bg-accent-subtle font-medium" : "border-border bg-surface",
              )}
            >
              {PERIODS[key]}
            </Link>
          ))}
        </nav>
      </header>

      <nav aria-label="Seções" className="flex gap-3 overflow-x-auto text-sm text-foreground-secondary">
        {[...snapshot.sections.map((s) => [s.key, s.title]), ["metas", "Metas"], ["rotinas", "Rotinas"]].map(([key, title]) => (
          <a key={key} href={`#${key}`} className="shrink-0 hover:underline">{title}</a>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Attention items={snapshot.attention} />
        </div>
        <Card className="lg:col-span-2">
          <h2 className="text-lg font-semibold">Briefing</h2>
          {buildBriefing(snapshot).map((block) => (
            <div key={block.title} className="mt-2">
              <h3 className="text-xs font-medium uppercase text-foreground-muted">{block.title}</h3>
              {block.lines.map((line) => (
                <p key={line} className="text-sm text-foreground-secondary">{line}</p>
              ))}
            </div>
          ))}
        </Card>
      </div>

      {snapshot.sections.map((section) => (
        <section key={section.key} id={section.key} className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">{section.title}</h2>
            <Link href={section.href} className="text-xs text-accent-strong hover:underline">Abrir módulo</Link>
          </div>
          <div className="flex flex-wrap gap-px overflow-hidden rounded-md border border-border bg-border">
            {section.indicators.map((indicator) => (
              <IndicatorCell key={indicator.key} indicator={indicator} timezone={timezone} />
            ))}
          </div>
          {section.key === "finance" && snapshot.portfolio && <PortfolioPanel data={snapshot.portfolio} />}
          {section.key === "finance" && !snapshot.portfolio && (
            <p className="text-xs text-foreground-secondary">LTV da carteira indisponível.</p>
          )}
          {section.notes?.map((note) => <p key={note} className="text-xs text-foreground-secondary">{note}</p>)}
          {section.key === "finance" && snapshot.history.length > 0 && <CashHistory history={snapshot.history} />}
          {section.key === "commercial" && snapshot.lossReasons.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold">Motivos de perda no período</h3>
              <ul className="mt-2 space-y-1">
                {snapshot.lossReasons.map((loss) => (
                  <li key={loss.reason} className="grid grid-cols-[minmax(0,12rem)_1fr_2rem] items-center gap-2 text-xs">
                    <span className="truncate">{loss.reason}</span>
                    <span className="h-2 rounded-sm bg-accent-strong" style={{ width: `${(loss.count / snapshot.lossReasons[0].count) * 100}%` }} />
                    <span className="text-right">{loss.count}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
      ))}

      <Card id="metas">
        <h2 className="text-lg font-semibold">Metas executivas</h2>
        <Goals goals={snapshot.goals} actions={goalActions} />
        {goalForm}
      </Card>

      <Card id="rotinas">
        <h2 className="text-lg font-semibold">Rotinas e fontes</h2>
        <ul className="divide-y divide-border-subtle">
          {snapshot.syncs.map((sync) => (
            <li key={sync.name} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className="font-medium">{sync.name}</span>
              <span className="text-xs text-foreground-secondary">
                {sync.detail}
                {sync.lastRunAt && ` Última execução: ${new Date(sync.lastRunAt).toLocaleString("pt-BR", { timeZone: timezone })}.`}
                {sync.lastSuccessAt && ` Último sucesso: ${new Date(sync.lastSuccessAt).toLocaleString("pt-BR", { timeZone: timezone })}.`}
              </span>
              <Badge status={sync.status} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
