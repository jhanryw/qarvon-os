// Detectores de variação: ontem contra várias referências. Uma ocorrência por (cliente, indicador, objetivo), com todas
// as referências que passaram do limite no mesmo sentido — várias referências não viram vários avisos.
import { addDays } from "@/lib/meta-marketing/dates";
import { CATALOG, type TypeKey } from "@/lib/intelligence/catalog";
import { limitsOf, maxCostOf, objectivesOf, type LimitKey, type Settings } from "@/lib/intelligence/config";
import { totals, whole, type Group, type GroupKind, type MetricData, type Range, type Totals } from "@/lib/intelligence/metrics";
import type { Signal } from "@/lib/intelligence/engine";

export const KIND_LABEL: Record<GroupKind, string> = { CONVERSATIONS: "Conversas", LEADS: "Leads", PURCHASES: "Compras", OTHER: "Outras campanhas" };
export const UNIT: Record<GroupKind, string> = { CONVERSATIONS: "conversa", LEADS: "lead", PURCHASES: "compra", OTHER: "resultado" };

export const money = (v: number, currency: string) => v.toLocaleString("pt-BR", { style: "currency", currency });
export const decimal = (v: number, digits = 2) => v.toLocaleString("pt-BR", { maximumFractionDigits: digits });
export const shortDate = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const rangeText = (r: Range) => (r.since === r.until ? shortDate(r.since) : `${shortDate(r.since)}–${shortDate(r.until)}`);
export const signed = (pct: number) => `${pct > 0 ? "+" : ""}${decimal(pct, 0)}%`;
export const variation = (current: number | null, reference: number | null) =>
  current === null || reference === null || reference <= 0 ? null : (current / reference - 1) * 100;

interface Reference { label: string; current: Range; previous: Range; days: [number, number] }
/** em ordem de precedência: se referências discordam do sentido, vale o da primeira */
export function references(yesterday: string): Reference[] {
  const day = (offset: number): Range => ({ since: addDays(yesterday, -offset), until: addDays(yesterday, -offset) });
  const span = (from: number, to: number): Range => ({ since: addDays(yesterday, -from), until: addDays(yesterday, -to) });
  return [
    { label: "vs média dos 7 dias anteriores", current: day(0), previous: span(7, 1), days: [1, 7] },
    { label: "últimos 7 dias vs 7 anteriores", current: span(6, 0), previous: span(13, 7), days: [7, 7] },
    { label: "vs mesmo dia da semana anterior", current: day(0), previous: day(7), days: [1, 1] },
    { label: "vs anteontem", current: day(0), previous: day(1), days: [1, 1] },
  ];
}

interface Metric {
  limit: LimitKey;
  up: TypeKey | null; down: TypeKey | null;
  name: (kind: GroupKind) => string;
  value: (t: Totals, days: number) => number | null;
  format: (v: number, currency: string) => string;
}
const METRICS: Metric[] = [
  { limit: "cost", up: "COST_UP", down: "COST_DOWN", name: (k) => `custo por ${UNIT[k]}`, value: (t) => t.cost, format: money },
  { limit: "volume", up: "VOLUME_UP", down: "VOLUME_DOWN", name: (k) => `${KIND_LABEL[k].toLowerCase()} por dia`, value: (t, days) => (t.results === null ? (t.spend > 0 ? null : 0) : t.results / days), format: (v) => decimal(v, 1) },
  { limit: "ctr", up: null, down: "CTR_DOWN", name: () => "CTR de link", value: (t) => t.ctrLink, format: (v) => `${decimal(v)}%` },
  { limit: "cpm", up: "CPM_UP", down: null, name: () => "CPM", value: (t) => t.cpm, format: money },
  { limit: "cpc", up: "CPC_UP", down: null, name: () => "CPC de link", value: (t) => t.cpcLink, format: money },
  { limit: "roas", up: "ROAS_UP", down: "ROAS_DOWN", name: () => "ROAS", value: (t) => t.roas, format: (v) => decimal(v) },
];

export const DETECTOR_TYPES = new Set<TypeKey>([...METRICS.flatMap((m) => [m.up, m.down]).filter((t): t is TypeKey => t !== null), "COST_ABOVE_LIMIT"]);
export const subjectOf = (g: Pick<Group, "kind" | "currency">) => `${g.kind}:${g.currency}`;

export interface Detection {
  signals: Signal[];
  /** por "cliente|assunto": por que não há sinal. Ausente = avaliado normalmente */
  skipped: Map<string, "keep" | "silent">;
}

export function detect(data: MetricData, options: { yesterday: string; firstSeenAt: string; org: Settings; clients: Map<string, Settings>; names: Map<string, string>; historical?: boolean }): Detection {
  const { yesterday, firstSeenAt, org, clients, names, historical } = options;
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const signals: Signal[] = [];
  const skipped: Detection["skipped"] = new Map();

  for (const g of data.groups) {
    const name = names.get(g.clientId);
    if (!name) continue;
    const own = clients.get(g.clientId);
    const subject = subjectOf(g), key = `${g.clientId}|${subject}`;
    if (g.kind !== "OTHER" && !objectivesOf(org, own).includes(g.kind)) { skipped.set(key, "silent"); continue; }
    // numa simulação não se sabe o estado passado das campanhas nem das sincronizações
    if (!historical) {
      if (g.accountIds.some((id) => !accounts.get(id)!.fresh)) { skipped.set(key, "keep"); continue; }
      // campanhas pausadas de propósito não geram alerta
      if (!g.active) { skipped.set(key, "silent"); continue; }
    }
    // ontem pela metade: não avalia nem encerra nada
    if (g.accountIds.some((id) => accounts.get(id)!.partialDates?.includes(yesterday))) { skipped.set(key, "keep"); continue; }
    const complete = (range: Range) => g.accountIds.every((id) => whole(accounts.get(id)!, range.since, range.until));
    const refs = references(yesterday).filter((r) => complete(r.previous) && complete(r.current)).map((r) => ({ ...r, now: totals(g.days, r.current), then: totals(g.days, r.previous) }))
      // sem investimento no período atual não há o que comparar (conta parada é problema técnico, não de desempenho)
      .filter((r) => r.now.spend > 0 && r.then.spend > 0);

    const day = totals(g.days, { since: yesterday, until: yesterday });
    const context = `Ontem: ${money(day.spend, g.currency)} investidos${g.kind === "OTHER" ? "" : ` · ${day.results ?? "sem dado de"} ${KIND_LABEL[g.kind].toLowerCase()}`}.`;
    const push = (type: TypeKey, message: string, details: string[]) => signals.push({
      clientId: g.clientId, type, subject, stage: "", severity: "positive" in CATALOG[type] && CATALOG[type].positive ? "INFO" : "WARNING",
      message, firstSeenAt, details,
    });

    const limits = limitsOf(org, own);
    for (const metric of METRICS) {
      if (g.kind === "OTHER" && (metric.limit === "cost" || metric.limit === "volume" || metric.limit === "roas")) continue;
      const compared = refs.flatMap((r) => {
        const current = metric.value(r.now, r.days[0]), previous = metric.value(r.then, r.days[1]);
        const pct = variation(current, previous);
        if (pct === null) return [];
        const type = Math.abs(pct) < limits[metric.limit] - 1e-9 ? null : pct > 0 ? metric.up : metric.down;
        return [{ type, current: current!, text: `${signed(pct)} ${r.label} (${metric.format(previous!, g.currency)})`, weekly: r.days[0] > 1,
          detail: `${r.label}: ${metric.format(current!, g.currency)} (${rangeText(r.current)}) contra ${metric.format(previous!, g.currency)} (${rangeText(r.previous)}) = ${signed(pct)}${type ? " · passou do limite" : ""}` }];
      });
      const first = compared.find((c) => c.type);
      if (!first) continue;
      const head = `${KIND_LABEL[g.kind]}: ${metric.name(g.kind)} ${metric.format(first.current, g.currency)}${first.weekly ? " (7 dias)" : ""}: `;
      // o push corta em 300 caracteres: entram só referências inteiras
      const cited: string[] = [];
      for (const c of compared.filter((x) => x.type === first.type)) if (!cited.length || `${head}${[...cited, c.text].join("; ")}. ${context}`.length <= 300) cited.push(c.text);
      push(first.type!, `${head}${cited.join("; ")}. ${context}`, [...compared.map((c) => c.detail), `limite para avisar: ${limits[metric.limit]}%`]);
    }

    const max = g.kind === "OTHER" ? undefined : maxCostOf(org, own)[g.kind];
    if (max && day.cost !== null && day.cost > max) {
      push("COST_ABOVE_LIMIT", `${KIND_LABEL[g.kind]}: custo por ${UNIT[g.kind]} ${money(day.cost, g.currency)}, acima do limite de ${money(max, g.currency)}. ${context}`,
        [`${shortDate(yesterday)}: custo por ${UNIT[g.kind]} ${money(day.cost, g.currency)} · limite ${money(max, g.currency)}`]);
    }
  }
  return { signals, skipped };
}
