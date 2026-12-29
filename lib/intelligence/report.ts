// Texto do relatório diário: push curto (≤300 caracteres) e versão para copiar no WhatsApp. Puro.
import { addDays } from "@/lib/meta-marketing/dates";
import { CATALOG } from "@/lib/intelligence/catalog";
import { indicatorsOf, objectivesOf, shareIndicatorsOf, type Indicator, type Settings } from "@/lib/intelligence/config";
import { decimal, money, signed, variation, KIND_LABEL, UNIT } from "@/lib/intelligence/detectors";
import { totals, whole, type MetricData, type Totals } from "@/lib/intelligence/metrics";
import { clientTitle, HIDDEN_BODY, type Candidate } from "@/lib/notifications/engine";

export interface Balance { accountName: string; currency: string; available: number | null; autonomyDays: number | null; verified: boolean }
/** pushBody e internalText são para a agência; fullText é o que se copia para o cliente */
export interface Report { pushBody: string; internalText: string; fullText: string; complete: boolean }

/** o push do relatório, igual no envio real e na simulação */
export const reportNotice = (clientId: string, clientName: string, date: string, body: string): Candidate => ({
  topic: "SUMMARY", severity: "INFO", title: clientTitle(clientName, CATALOG.DAILY_REPORT.label), publicTitle: CATALOG.DAILY_REPORT.label,
  body, publicBody: HIDDEN_BODY, url: CATALOG.DAILY_REPORT.url(clientId), dedupeKey: `report:${clientId}:${date}`,
});

const RESULT_INDICATORS = {
  CONVERSATIONS: { count: "conversations", cost: "cpConversation" },
  LEADS: { count: "leads", cost: "cpl" },
  PURCHASES: { count: "purchases", cost: "cpa" },
} as const;

interface ReportInput { clientId: string; clientName: string; date: string; data: MetricData; org: Settings; own?: Settings; balances: Balance[] }

export function buildReport(input: ReportInput): Report {
  const internal = render(input, indicatorsOf(input.org, input.own));
  const share = render(input, shareIndicatorsOf(input.org, input.own));
  return { complete: internal.complete, pushBody: internal.pushBody, internalText: internal.text, fullText: share.text };
}

function render(input: ReportInput, indicators: Indicator[]): { complete: boolean; pushBody: string; text: string } {
  const { data, date, clientId } = input;
  const show = new Set<Indicator>(indicators);
  const objectives = objectivesOf(input.org, input.own);
  const accounts = data.accounts.filter((a) => a.clientId === clientId);
  const complete = accounts.every((a) => a.fresh && !a.partialDates?.includes(date));
  const day = { since: date, until: date }, before = { since: addDays(date, -1), until: addDays(date, -1) }, prev7 = { since: addDays(date, -7), until: addDays(date, -1) };
  const [y, m, d] = date.split("-");
  const title = `*Relatório de tráfego — ${input.clientName}*`;
  const lines = [title, `${d}/${m}/${y}`];
  const push: string[] = [];
  const otherPush: string[] = [];
  if (!complete) {
    lines.push("", "Os números de ontem ainda não estão completos: a sincronização com a Meta não terminou.");
    return { complete, text: lines.join("\n"), pushBody: `Números de ${d}/${m} indisponíveis: a sincronização com a Meta não terminou.` };
  }

  const covered = (ids: string[], since: string) => ids.every((id) => { const a = accounts.find((x) => x.id === id); return !!a && whole(a, since, date); });
  const compare = (ids: string[], current: number | null, dayValue: number | null, averageValue: number | null) => {
    const parts: string[] = [];
    const push7 = show.has("vsPrev7") && covered(ids, prev7.since) ? variation(current, averageValue) : null;
    const push1 = show.has("vsDayBefore") && covered(ids, before.since) ? variation(current, dayValue) : null;
    if (push7 !== null) parts.push(`${signed(push7)} vs 7 dias`);
    if (push1 !== null) parts.push(`${signed(push1)} vs dia anterior`);
    return parts.length ? ` (${parts.join(" · ")})` : "";
  };

  const currencies = [...new Set(accounts.map((a) => a.currency))];
  if (show.has("spend")) for (const currency of currencies) {
    const mine = accounts.filter((a) => a.currency === currency);
    const at = (since: string, until: string) => mine.reduce((sum, a) => sum + Object.entries(a.spendByDate).reduce((s, [k, v]) => s + (k >= since && k <= until ? v : 0), 0), 0);
    const spend = at(date, date);
    lines.push("", `Investimento: ${money(spend, currency)}${compare(mine.map((a) => a.id), spend, at(before.since, before.until), at(prev7.since, prev7.until) / 7)}`);
    push.push(`${money(spend, currency)} investidos`);
  }

  // no push, uma comparação só por resultado: com os 7 dias anteriores e, sem eles, com anteontem
  const headline = (ids: string[], current: number | null, dayValue: number | null, averageValue: number | null) => {
    const week = show.has("vsPrev7") && covered(ids, prev7.since) ? variation(current, averageValue) : null;
    if (week !== null) return ` (${signed(week)} vs. 7 dias)`;
    const last = show.has("vsDayBefore") && covered(ids, before.since) ? variation(current, dayValue) : null;
    return last === null ? "" : ` (${signed(last)} vs. anteontem)`;
  };
  const mine = data.groups.filter((x) => x.clientId === clientId && (x.kind === "OTHER" || objectives.includes(x.kind)));
  // com um só objetivo no dia o texto é corrido; com vários, cada custo fica junto do seu resultado
  const several = mine.filter((g) => g.kind !== "OTHER" && totals(g.days, day).spend > 0).length > 1;

  for (const g of mine) {
    const now = totals(g.days, day);
    if (now.spend === 0) continue;
    const then = totals(g.days, before), week = totals(g.days, prev7);
    const block: string[] = [];
    const ratio = (key: Indicator, label: string, pick: (t: Totals) => number | null, format: (v: number) => string) => {
      const value = pick(now);
      if (show.has(key) && value !== null) block.push(`• ${label}: ${format(value)}${compare(g.accountIds, value, pick(then), pick(week))}`);
    };
    const cash = (v: number) => money(v, g.currency);
    const percent = (v: number) => `${decimal(v)}%`;
    if (g.kind !== "OTHER") {
      const keys = RESULT_INDICATORS[g.kind];
      if (show.has(keys.count) && now.results !== null) {
        block.push(`• ${KIND_LABEL[g.kind]}: ${now.results}${compare(g.accountIds, now.results, then.results, week.results === null ? null : week.results / 7)}`);
      }
      ratio(keys.cost, `Custo por ${UNIT[g.kind]}`, (t) => t.cost, cash);
      const unit = UNIT[g.kind];
      const count = show.has(keys.count) && now.results !== null ? `${now.results} ${now.results === 1 ? unit : KIND_LABEL[g.kind].toLowerCase()}` : "";
      const price = show.has(keys.cost) ? now.cost : null;
      const compared = price !== null
        ? headline(g.accountIds, price, then.cost, week.cost)
        : count ? headline(g.accountIds, now.results, then.results, week.results === null ? null : week.results / 7) : "";
      if (price === null) { if (count) push.push(`${count}${compared}`); }
      else if (!count) push.push(`${cash(price)} por ${unit}${compared}`);
      else if (several) push.push(`${count} a ${cash(price)}${compared}`);
      else push.push(count, `${cash(price)} por ${unit}${compared}`);
      if (g.kind === "PURCHASES") {
        ratio("roas", "ROAS", (t) => t.roas, (v) => decimal(v));
        if (show.has("roas") && now.roas !== null) push.push(`ROAS ${decimal(now.roas)}`);
      }
      const goal = data.goals.find((x) => x.clientId === clientId && x.kind === g.kind);
      if (show.has("goal") && goal?.cost) block.push(`• Meta de custo: ${cash(goal.cost)}${now.cost === null ? "" : now.cost <= goal.cost ? " — dentro da meta" : " — acima da meta"}`);
      else if (show.has("goal") && goal?.roas) block.push(`• Meta de ROAS: ${decimal(goal.roas)}${now.roas === null ? "" : now.roas >= goal.roas ? " — dentro da meta" : " — abaixo da meta"}`);
    }
    if (g.kind === "OTHER") {
      if (show.has("ctrLink") && now.ctrLink !== null) otherPush.push(`CTR de link ${percent(now.ctrLink)}`);
      if (show.has("cpcLink") && now.cpcLink !== null) otherPush.push(`CPC de link ${cash(now.cpcLink)}`);
    }
    ratio("ctrLink", "CTR (link)", (t) => t.ctrLink, percent);
    ratio("cpcLink", "CPC (link)", (t) => t.cpcLink, cash);
    ratio("ctr", "CTR (todos os cliques)", (t) => t.ctr, percent);
    ratio("cpc", "CPC (todos os cliques)", (t) => t.cpc, cash);
    if (block.length) lines.push("", `*${KIND_LABEL[g.kind]}*`, ...block);
  }

  if (show.has("balance") || show.has("autonomy")) for (const b of input.balances) {
    if (b.available === null) continue;
    const parts: string[] = [];
    if (show.has("balance")) parts.push(`${money(b.available, b.currency)}${b.verified ? "" : " (estimado)"}`);
    if (show.has("autonomy") && b.autonomyDays !== null) parts.push(`cerca de ${decimal(b.autonomyDays, 0)} dia(s)`);
    if (!parts.length) continue;
    lines.push("", `Saldo${input.balances.length > 1 ? ` — ${b.accountName}` : ""}: ${parts.join(" · ")}`);
    push.push(`Saldo ${parts.join(", ")}`);
  }

  // corta por partes inteiras: nunca um número pela metade
  let body = "";
  for (const part of push.length > currencies.length ? push : [...push, ...otherPush]) if (`${body} · ${part}`.length <= 290) body = body ? `${body} · ${part}` : part;
  return { complete, text: lines.join("\n"), pushBody: body ? `${body}.` : `Nenhum investimento registrado em ${d}/${m}.` };
}
