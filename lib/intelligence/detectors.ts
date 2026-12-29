// Detectores de variação: ontem contra várias referências. Uma ocorrência por (cliente, indicador, objetivo), com todas
// as referências que passaram do limite no mesmo sentido — várias referências não viram vários avisos.
import { addDays } from "@/lib/meta-marketing/dates";
import { CATALOG, type TypeKey } from "@/lib/intelligence/catalog";
import { limitsOf, maxCostOf, objectivesOf, type LimitKey, type Settings } from "@/lib/intelligence/config";
import type { ResultKind } from "@/lib/meta-marketing/results";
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

interface Reference { label: string; against: string; current: Range; previous: Range; days: [number, number] }
/** em ordem de precedência: se referências discordam do sentido, vale o da primeira */
export function references(yesterday: string): Reference[] {
  const day = (offset: number): Range => ({ since: addDays(yesterday, -offset), until: addDays(yesterday, -offset) });
  const span = (from: number, to: number): Range => ({ since: addDays(yesterday, -from), until: addDays(yesterday, -to) });
  return [
    { label: "vs média dos 7 dias anteriores", against: "na média dos 7 dias anteriores", current: day(0), previous: span(7, 1), days: [1, 7] },
    { label: "últimos 7 dias vs 7 anteriores", against: "nos 7 dias anteriores", current: span(6, 0), previous: span(13, 7), days: [7, 7] },
    { label: "vs mesmo dia da semana anterior", against: "no mesmo dia da semana passada", current: day(0), previous: day(7), days: [1, 1] },
    { label: "vs anteontem", against: "anteontem", current: day(0), previous: day(1), days: [1, 1] },
  ];
}

interface Metric {
  limit: LimitKey;
  up: TypeKey | null; down: TypeKey | null;
  name: (kind: GroupKind) => string;
  value: (t: Totals, days: number) => number | null;
  format: (v: number, currency: string) => string;
  /** título do aviso, com o número principal */
  headline: (kind: GroupKind, rose: boolean, pct: string) => string;
  /** o valor de agora numa frase; `weekly` = janela de 7 dias */
  phrase: (value: string, kind: GroupKind, weekly: boolean) => string;
}
const when = (weekly: boolean) => (weekly ? "nos últimos 7 dias" : "ontem");
const rate = (name: string) => (value: string, _: GroupKind, weekly: boolean) => `${name} de ${value} ${when(weekly)}`;
const METRICS: Metric[] = [
  { limit: "cost", up: "COST_UP", down: "COST_DOWN", name: (k) => `custo por ${UNIT[k]}`, value: (t) => t.cost, format: money,
    headline: (k, rose, pct) => `Custo por ${UNIT[k]} ${rose ? "aumentou" : "caiu"} ${pct}`, phrase: (v, k, weekly) => `Custo de ${v} por ${UNIT[k]} ${when(weekly)}` },
  { limit: "volume", up: "VOLUME_UP", down: "VOLUME_DOWN", name: (k) => `${KIND_LABEL[k].toLowerCase()} por dia`, value: (t, days) => (t.results === null ? (t.spend > 0 ? null : 0) : t.results / days), format: (v) => decimal(v, 1),
    headline: (k, rose, pct) => `${KIND_LABEL[k]} ${rose ? "aumentaram" : "caíram"} ${pct}`,
    phrase: (v, k, weekly) => (weekly ? `Média de ${v} ${KIND_LABEL[k].toLowerCase()} por dia ${when(weekly)}` : `${v} ${v === "1" ? UNIT[k] : KIND_LABEL[k].toLowerCase()} ontem`) },
  { limit: "ctr", up: null, down: "CTR_DOWN", name: () => "CTR de link", value: (t) => t.ctrLink, format: (v) => `${decimal(v)}%`,
    headline: (_, rose, pct) => `CTR de link ${rose ? "aumentou" : "caiu"} ${pct}`, phrase: rate("CTR de link") },
  { limit: "cpm", up: "CPM_UP", down: null, name: () => "CPM", value: (t) => t.cpm, format: money,
    headline: (_, rose, pct) => `CPM ${rose ? "aumentou" : "caiu"} ${pct}`, phrase: rate("CPM") },
  { limit: "cpc", up: "CPC_UP", down: null, name: () => "CPC de link", value: (t) => t.cpcLink, format: money,
    headline: (_, rose, pct) => `CPC de link ${rose ? "aumentou" : "caiu"} ${pct}`, phrase: rate("CPC de link") },
  { limit: "roas", up: "ROAS_UP", down: "ROAS_DOWN", name: () => "ROAS", value: (t) => t.roas, format: (v) => decimal(v),
    headline: (_, rose, pct) => `ROAS ${rose ? "aumentou" : "caiu"} ${pct}`, phrase: rate("ROAS") },
];

export const DETECTOR_TYPES = new Set<TypeKey>([...METRICS.flatMap((m) => [m.up, m.down]).filter((t): t is TypeKey => t !== null), "COST_ABOVE_LIMIT"]);
export const subjectOf = (g: Pick<Group, "kind" | "currency">) => `${g.kind}:${g.currency}`;

export interface Detection {
  signals: Signal[];
  /** por "cliente|assunto": por que não há sinal. Ausente = avaliado normalmente */
  skipped: Map<string, "keep" | "silent">;
  /** por "cliente|tipo|assunto": os números de agora do que NÃO está acontecendo, para avisar a recuperação */
  current: Map<string, string>;
}

export function detect(data: MetricData, options: { yesterday: string; firstSeenAt: string; org: Settings; clients: Map<string, Settings>; names: Map<string, string>; historical?: boolean }): Detection {
  const { yesterday, firstSeenAt, org, clients, names, historical } = options;
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const signals: Signal[] = [];
  const skipped: Detection["skipped"] = new Map();
  const current: Detection["current"] = new Map();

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
    const results = g.kind === "OTHER" || day.results === null ? "" : `${decimal(day.results, 0)} ${day.results === 1 ? UNIT[g.kind] : KIND_LABEL[g.kind].toLowerCase()}`;
    const spent = `${money(day.spend, g.currency)} investidos`;
    const push = (type: TypeKey, headline: string, message: string, details: string[]) => signals.push({
      clientId: g.clientId, type, subject, stage: "", severity: "positive" in CATALOG[type] && CATALOG[type].positive ? "INFO" : "WARNING",
      headline, message, firstSeenAt, details,
    });
    // o push corta em 300 caracteres: só entram trechos inteiros
    const fits = (text: string, more: string) => (text.length + more.length <= 300 ? text + more : text);

    const limits = limitsOf(org, own);
    for (const metric of METRICS) {
      if (g.kind === "OTHER" && (metric.limit === "cost" || metric.limit === "volume" || metric.limit === "roas")) continue;
      const compared = refs.flatMap((r) => {
        const value = metric.value(r.now, r.days[0]), previous = metric.value(r.then, r.days[1]);
        const pct = variation(value, previous);
        if (pct === null) return [];
        const type = Math.abs(pct) < limits[metric.limit] - 1e-9 ? null : pct > 0 ? metric.up : metric.down;
        const weekly = r.days[0] > 1;
        return [{ type, pct, weekly, value: metric.format(value!, g.currency), versus: `${metric.format(previous!, g.currency)} ${r.against} (${signed(pct)})`,
          detail: `${r.label}: ${metric.format(value!, g.currency)} (${rangeText(r.current)}) contra ${metric.format(previous!, g.currency)} (${rangeText(r.previous)}) = ${signed(pct)}${type ? " · passou do limite" : ""}` }];
      });
      if (!compared.length) continue;
      const sentence = (c: (typeof compared)[number]) => `${metric.phrase(c.value, g.kind, c.weekly)}, contra ${c.versus}`;
      const first = compared.find((c) => c.type);
      for (const type of [metric.up, metric.down]) {
        if (type && type !== first?.type) current.set(`${g.clientId}|${type}|${subject}`, `${sentence(compared[0])}.`);
      }
      if (!first) continue;
      let text = sentence(first);
      for (const c of compared.filter((x) => x !== first && x.type === first.type)) text = fits(text, c.weekly === first.weekly ? `, ${c.versus}` : `; ${sentence(c)}`);
      const context = metric.limit === "cost" ? [results, `${spent} ontem.`].filter(Boolean).join(", ")
        : metric.limit === "volume" ? `${spent} ontem.` : `Ontem: ${[spent, results].filter(Boolean).join(", ")}.`;
      const rose = first.type === metric.up;
      push(first.type!, metric.headline(g.kind, rose, `${decimal(Math.abs(first.pct), 0)}%`), fits(`${text}.`, ` ${context}`), [...compared.map((c) => c.detail), `limite para avisar: ${limits[metric.limit]}%`]);
    }

    const max = g.kind === "OTHER" ? undefined : maxCostOf(org, own)[g.kind];
    if (max && day.cost !== null) {
      const now = `Custo de ${money(day.cost, g.currency)} por ${UNIT[g.kind as ResultKind]} ontem`;
      if (day.cost > max) {
        push("COST_ABOVE_LIMIT", `Custo por ${UNIT[g.kind as ResultKind]} acima do limite`, `${now}, acima do limite de ${money(max, g.currency)}. ${[results, `${spent}.`].filter(Boolean).join(", ")}`,
          [`${shortDate(yesterday)}: custo por ${UNIT[g.kind as ResultKind]} ${money(day.cost, g.currency)} · limite ${money(max, g.currency)}`]);
      } else current.set(`${g.clientId}|COST_ABOVE_LIMIT|${subject}`, `${now}, dentro do limite de ${money(max, g.currency)}.`);
    }
  }
  return { signals, skipped, current };
}
