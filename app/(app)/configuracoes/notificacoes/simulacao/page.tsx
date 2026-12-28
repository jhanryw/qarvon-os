import Link from "next/link";
import { redirect } from "next/navigation";
import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { Card } from "@/components/ui/card";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { addDays, dateInTimezone } from "@/lib/meta-marketing/dates";
import { all, type Db } from "@/lib/performance/load";
import { CATALOG, TYPE_KEYS, isTypeKey } from "@/lib/intelligence/catalog";
import { loadMetricData } from "@/lib/intelligence/metrics";
import { loadConfig } from "@/lib/intelligence/run";
import { simulate, summarize } from "@/lib/intelligence/simulate";
import { DETECTOR_TYPES } from "@/lib/intelligence/detectors";

const PERIODS = [1, 7, 14, 30];
const MAX_BACK = 60;
const KIND = { report: "relatório", open: "novo", stage: "mudou", daily: "reaviso", resolved: "recuperação" } as const;
const br = (d: string) => d.split("-").reverse().join("/");
const label = (type: string) => (isTypeKey(type) ? CATALOG[type].label : type);
const field = "rounded-md border border-border bg-surface px-2 py-1 text-sm";

export default async function SimulationPage({ searchParams }: { searchParams: Promise<{ dias?: string; ate?: string; cliente?: string; tipo?: string }> }) {
  const { profile, organization, organizationId } = await getTenantContext();
  if (!can(profile.role, "notifications.manage")) redirect("/dashboard");
  const params = await searchParams;
  const now = new Date();
  const today = dateInTimezone(organization.timezone, now);
  const days = PERIODS.find((d) => String(d) === params.dias) ?? 14;
  const until = /^\d{4}-\d{2}-\d{2}$/.test(params.ate ?? "") && params.ate! <= today && params.ate! >= addDays(today, -MAX_BACK) ? params.ate! : today;
  const db = (await createClient()) as Db;

  const result = await (async () => {
    const config = await loadConfig(db, organizationId);
    if (!config) return null;
    const back = Math.round((Date.parse(today) - Date.parse(until)) / 86_400_000);
    const [data, clients] = await Promise.all([
      loadMetricData(db, organizationId, now, back + days + 16),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- linhas do PostgREST
      all<any>(() => db.from("clients").select("id, trade_name").eq("organization_id", organizationId).eq("status", "ACTIVE").is("archived_at", null).order("trade_name"), "clientes"),
    ]);
    const names = new Map<string, string>(clients.map((c) => [c.id, c.trade_name]));
    return { names, notices: simulate(data, { today: until, days, org: config.org, clients: config.clients, names }) };
  })().catch((e) => { console.error("simulação:", e instanceof Error ? e.message : "erro"); return null; });

  const view = result && summarize(result.notices, { clientId: params.cliente, type: params.tipo });

  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold">Configurações</h1>
      <SettingsSubnav active="notificacoes" />
      <p className="mb-3 text-sm"><Link href="/configuracoes/notificacoes" className="underline">Voltar</Link></p>
      {!result || !view ? <p className="text-sm text-foreground-muted">Simulação indisponível (verifique se as migrations foram aplicadas).</p> : (
        <div className="space-y-4">
          <form className="flex flex-wrap items-end gap-2 text-sm">
            <label className="flex flex-col text-xs">Período
              <select name="dias" defaultValue={days} className={field}>{PERIODS.map((d) => <option key={d} value={d}>{d} dia(s)</option>)}</select>
            </label>
            <label className="flex flex-col text-xs">Até
              <input type="date" name="ate" defaultValue={until} min={addDays(today, -MAX_BACK)} max={today} className={field} />
            </label>
            <label className="flex max-w-full flex-col text-xs">Cliente
              <select name="cliente" defaultValue={params.cliente ?? ""} className={field}>
                <option value="">Todos</option>
                {[...result.names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className="flex max-w-full flex-col text-xs">Tipo
              <select name="tipo" defaultValue={params.tipo ?? ""} className={field}>
                <option value="">Todos</option>
                {TYPE_KEYS.filter((t) => t === "DAILY_REPORT" || DETECTOR_TYPES.has(t)).map((t) => <option key={t} value={t}>{CATALOG[t].label}</option>)}
              </select>
            </label>
            <button className="rounded-md border border-border px-3 py-1">Filtrar</button>
          </form>

          <Card className="p-4 text-sm">
            <p className="font-semibold">{view.total} notificações de {br(addDays(until, 1 - days))} a {br(until)}</p>
            <p className="mt-1 text-xs text-foreground-muted">
              Relatórios diários e avisos de desempenho, com seus limites atuais e todos os tipos ativos. Não inclui saldo, problemas técnicos, leads, reuniões
              nem o resumo geral, e não sabe quais campanhas estavam pausadas na época. Os relatórios saem sem saldo (não há histórico dele).
              Problemas que já existiam no primeiro dia aparecem como novos; na ativação real eles ficam em silêncio até o dia seguinte.
              O horário é estimado: a partir das 8h, depois da sincronização.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <table className="w-full"><caption className="mb-1 text-left text-xs uppercase text-foreground-muted">Por cliente</caption>
                <tbody>{view.byClient.map(([id, n]) => <tr key={id}><td>{result.names.get(id)}</td><td className="text-right tabular-nums">{n}</td></tr>)}</tbody>
              </table>
              <table className="w-full"><caption className="mb-1 text-left text-xs uppercase text-foreground-muted">Por acontecimento</caption>
                <tbody>{view.byType.map(([type, n]) => <tr key={type}><td>{label(type)}</td><td className="text-right tabular-nums">{n}</td></tr>)}</tbody>
              </table>
            </div>
          </Card>

          {[...new Set(view.list.map((n) => n.date))].reverse().map((date) => {
            const list = view.list.filter((n) => n.date === date);
            return (
              <Card key={date} className="p-4 text-sm">
                <details>
                  <summary className="cursor-pointer font-medium">{br(date)} — {list.length} notificação(ões)</summary>
                  <ul className="mt-2 divide-y divide-border-subtle">
                    {list.map((n, i) => (
                      <li key={i} className="py-2">
                        <p className="text-xs text-foreground-muted">{br(n.date)} às {n.time} (estimado) · {label(n.type)} · {KIND[n.kind]}</p>
                        <p className="font-medium">{n.title}</p>
                        <p className="break-words text-foreground-secondary">{n.body}</p>
                        {n.details.length > 0 && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs underline">Comparações e valores</summary>
                            <ul className="mt-1 text-xs text-foreground-secondary">{n.details.map((d, j) => <li key={j} className="break-words">{d}</li>)}</ul>
                          </details>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
