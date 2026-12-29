import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/meta-marketing/dates";
import { detect } from "@/lib/intelligence/detectors";
import { buildReport } from "@/lib/intelligence/report";
import { simulate, summarize } from "@/lib/intelligence/simulate";
import { reconcile, type Occurrence } from "@/lib/intelligence/engine";
import { totals, type Group, type MetricData, type MetricDay } from "@/lib/intelligence/metrics";
import { parseSettings, type Settings } from "@/lib/intelligence/config";

const Y = "2027-01-20";
const day = (offset: number, over: Partial<MetricDay> = {}): MetricDay => ({ date: addDays(Y, -offset), spend: 100, impressions: 10000, clicks: 200, linkClicks: 100, results: 10, revenue: null, ...over });
const series = (yesterday: Partial<MetricDay> = {}, others: Partial<MetricDay> = {}) => [day(0, yesterday), ...Array.from({ length: 14 }, (_, i) => day(i + 1, others))];
const data = (days: MetricDay[], group: Partial<Group> = {}, fresh = true): MetricData => ({
  groups: [{ clientId: "c1", currency: "BRL", kind: "CONVERSATIONS", accountIds: ["a1"], active: true, days, ...group }],
  accounts: [{ id: "a1", clientId: "c1", currency: "BRL", timezone: "America/Fortaleza", fresh, firstDate: addDays(Y, -15), spendByDate: Object.fromEntries(days.map((d) => [d.date, d.spend])) }],
  goals: [],
});
const names = new Map([["c1", "Loja A"]]);
const run = (d: MetricData, org: Settings = {}, own?: Settings) => detect(d, { yesterday: Y, firstSeenAt: "2027-01-21T00:00:00Z", org, clients: new Map(own ? [["c1", own]] : []), names });
const types = (d: MetricData, org?: Settings, own?: Settings) => run(d, org, own).signals.map((s) => s.type).sort();

describe("somas e razões", () => {
  it("usa somas, ignora linha sem o dado e não divide por zero", () => {
    const t = totals([day(0, { linkClicks: null, results: 0 }), day(1, { results: 0 })], { since: addDays(Y, -1), until: Y });
    expect(t.ctrLink).toBe(1); // só a linha que tem cliques no link entra no denominador
    expect(t.cost).toBeNull();
    expect(totals([], { since: Y, until: Y })).toMatchObject({ spend: 0, results: null, cpm: null });
  });
});

describe("detectores", () => {
  it("estável não gera nada", () => {
    expect(types(data(series()))).toEqual([]);
  });

  it("custo subindo: um sinal só, citando todas as referências que passaram", () => {
    const [signal, ...rest] = run(data(series({ results: 5 }))).signals.filter((s) => s.type === "COST_UP");
    expect(rest).toEqual([]);
    expect(signal.message).toMatch(/^Custo de R\$\s20,00 por conversa ontem, contra R\$\s10,00 na média dos 7 dias anteriores \(\+100%\)/);
    expect(signal.message.length).toBeLessThanOrEqual(300);
    expect(signal.details).toHaveLength(5); // 4 referências + o limite
    expect(signal.headline).toBe("Custo por conversa aumentou 100%");
    expect(signal.message).toContain("anteontem (+100%)");
    expect(signal.message).toContain("5 conversas");
    expect(signal.subject).toBe("CONVERSATIONS:BRL");
  });

  it("acontecimentos independentes: volume, custo, CTR, CPM e CPC", () => {
    expect(types(data(series({ results: 5, impressions: 5000, linkClicks: 30 })))).toEqual(["COST_UP", "CPC_UP", "CPM_UP", "CTR_DOWN", "VOLUME_DOWN"]);
  });

  it("melhora vira sinal informativo", () => {
    const got = run(data(series({ results: 20 }))).signals;
    expect(got.map((s) => [s.type, s.severity]).sort()).toEqual([["COST_DOWN", "INFO"], ["VOLUME_UP", "INFO"]]);
  });

  it("zero resultados: volume cai, custo não é inventado", () => {
    expect(types(data(series({ results: 0 })))).toEqual(["VOLUME_DOWN"]);
    expect(types(data(series({ results: 3 }, { results: 0 })))).toEqual([]);
  });

  it("sem investimento ontem só a janela semanal é comparada", () => {
    expect(types(data(series({ spend: 0, results: 0, impressions: 0, linkClicks: 0, clicks: 0 })))).toEqual([]);
  });

  it("campanha pausada encerra em silêncio; sincronização atrasada mantém o que está aberto", () => {
    const paused = run(data(series({ results: 5 }), { active: false }));
    expect(paused.signals).toEqual([]);
    expect(paused.skipped.get("c1|CONVERSATIONS:BRL")).toBe("silent");
    const stale = run(data(series({ results: 5 }), {}, false));
    expect(stale.skipped.get("c1|CONVERSATIONS:BRL")).toBe("keep");
  });

  it("limite do cliente vence o da agência; objetivo não escolhido é ignorado", () => {
    const d = data(series({ results: 8 })); // custo +25%, volume -20%
    expect(types(d)).toEqual(["COST_UP"]);
    expect(types(d, parseSettings({ limits: { cost: 40 } }))).toEqual([]);
    expect(types(d, parseSettings({ limits: { cost: 40 } }), parseSettings({ limits: { cost: 10, volume: 10 } }))).toEqual(["COST_UP", "VOLUME_DOWN"]);
    expect(types(d, {}, parseSettings({ objectives: ["LEADS"] }))).toEqual([]);
    expect(types(data(series()), parseSettings({ maxCost: { CONVERSATIONS: 9 } }))).toEqual(["COST_ABOVE_LIMIT"]);
  });

  it("outras campanhas: só CTR, CPM e CPC", () => {
    expect(types(data(series({ results: 0, linkClicks: 30 }), { kind: "OTHER" }))).toEqual(["CPC_UP", "CTR_DOWN"]);
  });

  it("boa notícia avisa uma vez: sem reaviso nem recuperação", () => {
    const open: Occurrence = { id: "x", clientId: "c1", type: "VOLUME_UP", subject: "s", stage: "", severity: "INFO", title: "t", body: "b", simulated: false, notifiedAt: "2027-01-19T12:00:00Z", lastNotifiedOn: "2027-01-19" };
    const base = { open: [open], modeOf: () => "ON" as const, activatedAtOf: () => null, clients: names, today: "2027-01-20", hour: 9, now: new Date("2027-01-20T12:00:00Z"), newId: () => "n" };
    const signal = { clientId: "c1", type: "VOLUME_UP" as const, subject: "s", stage: "", severity: "INFO" as const, message: "m", firstSeenAt: "2027-01-20T00:00:00Z" };
    expect(reconcile({ ...base, signals: [signal] }).filter((a) => a.notify)).toEqual([]);
    expect(reconcile({ ...base, signals: [] }).filter((a) => a.notify)).toEqual([]);
    expect(reconcile({ ...base, signals: [], open: [{ ...open, type: "COST_UP" }] })[0].notify?.title).toBe("Loja A | Desempenho recuperado");
    expect(reconcile({ ...base, signals: [], absent: () => "keep" })).toEqual([]);
  });
});

describe("relatório", () => {
  const build = (d: MetricData, org: Settings = {}, own?: Settings) => buildReport({
    clientId: "c1", clientName: "Loja A", date: Y, data: d, org, own,
    balances: [{ accountName: "Conta", currency: "BRL", available: 300, autonomyDays: 3, verified: false }],
  });
  const text = (value: string) => value.replace(/\u00a0/g, " ");

  it("push curto e versão para o WhatsApp com comparações", () => {
    const r = build(data(series({ results: 20 })));
    expect(text(r.pushBody)).toBe("R$ 100,00 investidos · 20 conversas · R$ 5,00 por conversa (-50% vs. 7 dias) · Saldo R$ 300,00 (estimado), cerca de 3 dia(s).");
    expect(text(r.fullText)).toContain("*Relatório de tráfego — Loja A*\n20/01/2027");
    expect(text(r.fullText)).toContain("• Conversas: 20 (+100% vs 7 dias · +100% vs dia anterior)");
    expect(text(r.fullText)).toContain("• CTR (link): 1%");
    expect(r.fullText).not.toContain("todos os cliques");
    expect(r.pushBody.length).toBeLessThanOrEqual(300);
  });

  it("respeita os indicadores escolhidos pelo cliente", () => {
    const r = build(data(series()), {}, parseSettings({ indicators: ["spend"] }));
    expect(text(r.internalText)).toBe("*Relatório de tráfego — Loja A*\n20/01/2027\n\nInvestimento: R$ 100,00");
    expect(text(r.pushBody)).toBe("R$ 100,00 investidos.");
  });

  it("não apresenta números com sincronização incompleta", () => {
    const r = build(data(series(), {}, false));
    expect(r.complete).toBe(false);
    expect(r.fullText).not.toContain("R$");
  });
});

describe("sincronização incompleta", () => {
  it("dia pela metade não vira queda: não avalia, não encerra e não entra como referência", () => {
    const d = data(series({ results: 1, spend: 10 }));
    d.accounts[0].partialDates = [Y];
    const got = run(d);
    expect(got.signals).toEqual([]);
    expect(got.skipped.get("c1|CONVERSATIONS:BRL")).toBe("keep");
    expect(buildReport({ clientId: "c1", clientName: "Loja A", date: Y, data: d, org: {}, balances: [] }).complete).toBe(false);
    const older = data(series({ results: 5 }));
    older.accounts[0].partialDates = [addDays(Y, -1)];
    const [cost] = run(older).signals.filter((s) => s.type === "COST_UP");
    expect(cost.message).toContain("no mesmo dia da semana passada");
    expect(cost.message).not.toContain("anteontem");
  });
});

describe("textos do push", () => {
  const text = (value: string) => value.replace(/\u00a0/g, " ");

  it("título com o número principal e corpo com as referências", () => {
    const got = run(data(series({ results: 20 }))).signals;
    const cost = got.find((s) => s.type === "COST_DOWN")!, volume = got.find((s) => s.type === "VOLUME_UP")!;
    expect(cost.headline).toBe("Custo por conversa caiu 50%");
    expect(text(cost.message)).toBe("Custo de R$ 5,00 por conversa ontem, contra R$ 10,00 na média dos 7 dias anteriores (-50%), R$ 10,00 no mesmo dia da semana passada (-50%), R$ 10,00 anteontem (-50%). 20 conversas, R$ 100,00 investidos ontem.");
    expect(volume.headline).toBe("Conversas aumentaram 100%");
    expect(text(volume.message)).toMatch(/^20 conversas ontem, contra 10 na média dos 7 dias anteriores \(\+100%\).*R\$ 100,00 investidos ontem\.$/);
  });

  it("vários objetivos: cada custo fica junto do seu resultado", () => {
    const d = data(series());
    d.groups.push({ clientId: "c1", currency: "BRL", kind: "LEADS", accountIds: ["a1"], active: true, days: series({ results: 4 }, { results: 4 }) });
    expect(text(buildReport({ clientId: "c1", clientName: "Loja A", date: Y, data: d, org: {}, balances: [] }).pushBody))
      .toBe("R$ 100,00 investidos · 10 conversas a R$ 10,00 (0% vs. 7 dias) · 4 leads a R$ 25,00 (0% vs. 7 dias).");
  });

  it("a recuperação traz os números de agora", () => {
    const got = run(data(series()));
    expect(text(got.current.get("c1|COST_UP|CONVERSATIONS:BRL")!)).toBe("Custo de R$ 10,00 por conversa ontem, contra R$ 10,00 na média dos 7 dias anteriores (0%).");
  });
});

describe("relatório para o cliente", () => {
  it("por padrão não leva saldo, autonomia nem meta; o interno leva", () => {
    const d = data(series());
    d.goals = [{ clientId: "c1", kind: "CONVERSATIONS", cost: 9, roas: null }];
    const input = { clientId: "c1", clientName: "Loja A", date: Y, data: d, org: {}, balances: [{ accountName: "Conta", currency: "BRL", available: 300, autonomyDays: 3, verified: false }] };
    const r = buildReport(input);
    expect(r.internalText).toMatch(/Meta de custo[\s\S]*Saldo/);
    expect(r.fullText).not.toMatch(/Meta de|Saldo|dia\(s\)/);
    expect(buildReport({ ...input, own: parseSettings({ shareIndicators: ["balance"] }) }).fullText).toContain("Saldo");
  });
});

describe("simulação", () => {
  it("mostra o push exato, o horário, as comparações e conta por cliente e tipo", () => {
    // custo dobra em dois dias seguidos e volta ao normal
    const days = Array.from({ length: 20 }, (_, i) => day(i, { results: i === 2 || i === 3 ? 5 : 10 }));
    const d = data(days);
    d.accounts[0].firstDate = addDays(Y, -19);
    const notices = simulate(d, { today: addDays(Y, 1), days: 5, org: {}, clients: new Map(), names });
    const cost = notices.filter((n) => n.type === "COST_UP");
    expect(cost.map((n) => n.kind)).toEqual(["open", "daily", "resolved"]);
    expect(cost[0]).toMatchObject({ time: "08:00", title: "Loja A | Custo por conversa aumentou 100%" });
    expect(cost[0].details.join()).toContain("passou do limite");
    const all = summarize(notices);
    expect(all.byType.find(([t]) => t === "DAILY_REPORT")?.[1]).toBe(5);
    expect(all.byClient).toEqual([["c1", all.total]]);
    expect(summarize(notices, { type: "COST_UP" }).total).toBe(3);
    expect(summarize(notices, { clientId: "outro" }).total).toBe(0);
  });
});
