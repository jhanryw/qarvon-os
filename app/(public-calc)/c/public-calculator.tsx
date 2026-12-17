"use client";

import { useMemo, useRef, useState } from "react";
import type { PublicConfig } from "@/lib/growth/public/config";
import type { Results, ScenarioKey } from "@/lib/growth/engine";
import { METRICS, type BenchmarkMetric } from "@/lib/growth/benchmarks";
import { brl, num } from "@/lib/growth/format";
import { CAVEATS } from "@/lib/growth/report-caveats";
import { pickBenchmarks, type PublicInput } from "@/lib/growth/public/scenarios";

const ACCENT = "#1fc2a9";
const KEY = "qarvon_calc_session";
const STEPS = ["Segmento", "Funil comercial", "Faturamento e meta", "Ticket e capacidade", "Simulação", "Diagnóstico", "Receber relatório", "Reunião"];
const LABEL: Record<ScenarioKey, string> = { CONSERVATIVE: "Conservador", BASE: "Base", OPTIMISTIC: "Otimista" };
const RATE_FIELDS: Array<{ key: "qualificationRate" | "schedulingRate" | "showRate" | "closeRate"; metric: BenchmarkMetric; label: string; help: string }> = [
  { key: "qualificationRate", metric: "QUALIFICATION_RATE", label: "Leads que se tornam qualificados (%)", help: "De cada 100 contatos que chegam, quantos realmente têm perfil e interesse para comprar de você." },
  { key: "schedulingRate", metric: "SCHEDULING_RATE", label: "Qualificados que agendam uma conversa (%)", help: "Dos contatos qualificados, quantos marcam reunião, visita ou orçamento." },
  { key: "showRate", metric: "SHOW_RATE", label: "Agendados que comparecem (%)", help: "Dos que marcam, quantos aparecem de fato." },
  { key: "closeRate", metric: "CLOSE_RATE", label: "Atendidos que fecham a compra (%)", help: "Dos que comparecem, quantos viram cliente." },
];

type Form = Record<string, string>;
const toNum = (s: string | undefined, rate = false): number | null => { if (!s || !s.trim()) return null; const n = Number(s.replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? (rate ? n / 100 : n) : null; };

interface Sim { scenarios: Record<ScenarioKey, unknown>; results: Record<ScenarioKey, Results>; variationPct: number; sources: Array<{ metric: BenchmarkMetric; value: string; confidence: string; sampleSize: number | null; definition: string; origin: string; period: string }> }

async function post<T>(path: string, body: unknown): Promise<{ ok: boolean; data: T | null }> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, data: res.ok ? ((await res.json()) as T) : null };
  } catch { return { ok: false, data: null }; }
}

// Pré-preenche com referências APROVADAS do nicho; sem referência o campo fica vazio e o visitante informa a própria estimativa.
function applyBenchmarks(f: Form, config: PublicConfig, nicheKey: string): Form {
  const n = config.niches.find((x) => x.key === nicheKey);
  const picks = n ? pickBenchmarks(config.benchmarks, n.key, n.label) : {};
  const next: Form = { ...f, niche: nicheKey };
  for (const k of ["cpl", "conversionRate", "qualificationRate", "schedulingRate", "showRate", "closeRate", "avgTicket"]) delete next[k]; // nada do nicho anterior
  for (const m of Object.keys(METRICS) as BenchmarkMetric[]) {
    const field = METRICS[m].field, b = picks[m];
    if (field && b) next[field] = METRICS[m].kind === "rate" ? String(Math.round(Number(b.value) * 10000) / 100).replace(".", ",") : String(Number(b.value)).replace(".", ",");
  }
  return next;
}

export function PublicCalculator({ config }: { config: PublicConfig }) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<Form>(() => applyBenchmarks({ mode: "TARGET", targetKind: "INCREMENTAL" }, config, config.niches[0]?.key ?? ""));
  const [token, setToken] = useState<string | null>(null);
  const [sim, setSim] = useState<Sim | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contact, setContact] = useState({ name: "", whatsapp: "", email: "", consent: false, promotional: false });
  const [report, setReport] = useState<{ url: string; schedulable: boolean } | null>(null);
  const sessionPromise = useRef<Promise<string | null> | null>(null);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const niche = config.niches.find((n) => n.key === form.niche);
  const picked = useMemo(() => (niche ? pickBenchmarks(config.benchmarks, niche.key, niche.label) : {}), [config.benchmarks, niche]);
  function ensureSession(): Promise<string | null> {
    if (token) return Promise.resolve(token);
    if (!sessionPromise.current) {
      sessionPromise.current = (async () => {
        const stored = sessionStorage.getItem(KEY);
        if (stored) { setToken(stored); return stored; }
        const q = new URLSearchParams(window.location.search); const attribution: Record<string, string> = {};
        for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "campaign_id", "adset_id", "ad_id", "fbclid"]) { const v = q.get(k); if (v) attribution[k] = v.slice(0, 200); }
        if (document.referrer) try { attribution.referrer_host = new URL(document.referrer).host.slice(0, 200); } catch { /* ignora */ }
        const r = await post<{ sessionToken: string }>("/api/calc/session", { attribution });
        if (!r.data) return null;
        sessionStorage.setItem(KEY, r.data.sessionToken); setToken(r.data.sessionToken); return r.data.sessionToken;
      })();
    }
    return sessionPromise.current;
  }

  async function next(to: number) {
    setError(null);
    const t = await ensureSession();
    if (t && step <= 8) void post("/api/calc/event", { sessionToken: t, step: step });
    setStep(to);
  }

  function buildInput(): PublicInput {
    const mode = form.mode === "INVESTMENT" ? "INVESTMENT" : "TARGET";
    return { mode, niche: form.niche, company: form.company?.trim() || null, mediaInvestment: mode === "INVESTMENT" ? toNum(form.mediaInvestment) : null, targetRevenue: mode === "TARGET" ? toNum(form.targetRevenue) : null,
      targetKind: form.targetKind === "TOTAL" ? "TOTAL" : "INCREMENTAL", currentRevenue: toNum(form.currentRevenue), avgTicket: toNum(form.avgTicket), capacitySales: toNum(form.capacitySales), contributionMargin: toNum(form.contributionMargin, true),
      cpl: toNum(form.cpl), conversionRate: toNum(form.conversionRate, true), qualificationRate: toNum(form.qualificationRate, true), schedulingRate: toNum(form.schedulingRate, true), showRate: toNum(form.showRate, true), closeRate: toNum(form.closeRate, true), conversionDays: toNum(form.conversionDays) };
  }

  async function simulate() {
    setBusy(true); setError(null);
    const t = await ensureSession();
    const r = t ? await post<Sim>("/api/calc/simulate", { sessionToken: t, input: buildInput() }) : { ok: false, data: null };
    setBusy(false);
    if (!r.data) return setError("Não foi possível calcular agora. Confira os valores informados e tente novamente.");
    setSim(r.data); setStep(6);
  }

  async function sendContact() {
    if (!token) return;
    setBusy(true); setError(null);
    const r = await post<{ reportUrl: string; schedulable: boolean }>("/api/calc/contact", { sessionToken: token, name: contact.name, whatsapp: contact.whatsapp || null, email: contact.email || null, company: form.company?.trim() || null,
      consent: { notice_version: config.notice_version, promotional: contact.promotional } });
    setBusy(false);
    if (!r.data) return setError("Não foi possível registrar o contato. Verifique o nome e o WhatsApp ou e-mail.");
    setReport({ url: r.data.reportUrl, schedulable: r.data.schedulable });
  }

  async function schedule() {
    if (!token) return;
    setBusy(true);
    const r = await post<{ url: string }>("/api/calc/schedule", { sessionToken: token });
    setBusy(false);
    if (r.data?.url) window.location.href = r.data.url; else setError("O agendamento não está disponível agora.");
  }

  const field = (k: string, label: string, opts: { help?: string; suffix?: string; placeholder?: string; badge?: string } = {}) => (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      {opts.help && <span className="mt-0.5 block text-xs text-neutral-500">{opts.help}</span>}
      <div className="mt-1 flex items-center gap-2">
        <input inputMode="decimal" value={form[k] ?? ""} onChange={(e) => set(k, e.target.value)} placeholder={opts.placeholder ?? "informe o valor"} className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-3 text-base" />
        {opts.suffix && <span className="text-sm text-neutral-500">{opts.suffix}</span>}
      </div>
      {opts.badge && <span className="mt-1 block text-[11px] text-neutral-500">{opts.badge}</span>}
    </label>
  );
  const bmBadge = (m: BenchmarkMetric) => { const b = picked[m]; return b ? `Referência Qarvon aprovada (${b.confidence === "HIGH" ? "alta" : b.confidence === "MEDIUM" ? "média" : "baixa"} confiança${b.sample_size ? `, amostra ${b.sample_size}` : ""}) — você pode alterar.` : "Sem referência aprovada para este segmento: informe a sua estimativa."; };

  const r = sim?.results.BASE;
  const target = form.mode === "TARGET";
  return (
    <main className="mx-auto max-w-xl px-4 pb-24 pt-6">
      <header className="mb-4">
        <p className="text-xs font-bold tracking-widest" style={{ color: ACCENT }}>QARVON MEDIA</p>
        <h1 className="text-2xl font-black">{config.texts.title || "Calculadora de crescimento"}</h1>
        <p className="text-sm text-neutral-600">{config.texts.subtitle || "Simule quanto investir e o que esperar, com os números do seu negócio."}</p>
        <div className="mt-3 flex gap-1" aria-label={`Etapa ${step} de ${STEPS.length}`}>{STEPS.map((s, i) => <div key={s} className="h-1.5 flex-1 rounded" style={{ background: i < step ? ACCENT : "#e5e5e5" }} />)}</div>
        <p className="mt-1 text-xs text-neutral-500">Etapa {step} de {STEPS.length}: {STEPS[step - 1]}</p>
      </header>

      <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm">
        {step === 1 && (<>
          <label className="block"><span className="text-sm font-medium">Qual é o segmento do seu negócio?</span>
            <select value={form.niche} onChange={(e) => setForm((f) => applyBenchmarks(f, config, e.target.value))} className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-3 text-base">{config.niches.map((n) => <option key={n.key} value={n.key}>{n.label}</option>)}</select></label>
          <label className="block"><span className="text-sm font-medium">Nome da empresa (opcional)</span><input value={form.company ?? ""} onChange={(e) => set("company", e.target.value)} maxLength={160} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-3 text-base" /></label>
        </>)}
        {step === 2 && (<>
          <p className="text-sm text-neutral-600">Estes números descrevem o caminho entre um contato e uma venda. Se não souber, use sua melhor estimativa — todos podem ser ajustados depois.</p>
          {field("cpl", "Quanto custa, em média, cada contato (lead)?", { help: "Investimento em anúncios ÷ número de contatos recebidos.", suffix: "R$", badge: bmBadge("CPL") })}
          {field("conversionRate", "De cada 100 contatos, quantos viram clientes? (%)", { help: "Basta este número. Se preferir detalhar, preencha as quatro etapas abaixo.", suffix: "%", badge: bmBadge(picked.ECOMMERCE_CONVERSION ? "ECOMMERCE_CONVERSION" : "LEAD_TO_SALE") })}
          <details><summary className="cursor-pointer text-sm underline">Detalhar o funil (opcional)</summary>
            <p className="mt-1 text-xs text-neutral-500">Com as quatro etapas preenchidas, elas substituem o número acima.</p>
            <div className="mt-3 space-y-4">{RATE_FIELDS.map((f) => <div key={f.key}>{field(f.key, f.label, { help: f.help, suffix: "%", badge: bmBadge(f.metric) })}</div>)}</div></details>
        </>)}
        {step === 3 && (<>
          {field("currentRevenue", "Faturamento mensal atual", { suffix: "R$", help: "Média mensal recente. Usada para a meta total e para projetar o faturamento." })}
          <div className="flex gap-2">{(["TARGET", "INVESTMENT"] as const).map((m) => <button key={m} onClick={() => set("mode", m)} className={`flex-1 rounded-lg border px-3 py-3 text-sm ${form.mode === m ? "border-transparent text-white" : "border-neutral-300"}`} style={form.mode === m ? { background: ACCENT } : {}}>{m === "TARGET" ? "Tenho uma meta de faturamento" : "Tenho um orçamento de mídia"}</button>)}</div>
          {target ? (<>
            <div className="flex gap-2">{(["INCREMENTAL", "TOTAL"] as const).map((k) => <button key={k} onClick={() => set("targetKind", k)} className={`flex-1 rounded-lg border px-2 py-2 text-xs ${form.targetKind === k ? "border-neutral-900" : "border-neutral-300"}`}>{k === "INCREMENTAL" ? "Quero faturar a mais" : "Quero faturar no total"}</button>)}</div>
            {field("targetRevenue", form.targetKind === "TOTAL" ? "Faturamento mensal total desejado" : "Faturamento mensal adicional desejado", { suffix: "R$" })}
          </>) : field("mediaInvestment", "Quanto pode investir em anúncios por mês?", { suffix: "R$" })}
        </>)}
        {step === 4 && (<>
          {field("avgTicket", "Ticket médio (valor de cada venda)", { suffix: "R$", badge: bmBadge("AVG_TICKET") })}
          {field("capacitySales", "Quantas vendas novas por mês você consegue atender?", { help: "Sua capacidade operacional. Se a meta exigir mais, avisaremos.", placeholder: "opcional" })}
          {field("contributionMargin", "Margem de contribuição (opcional)", { suffix: "%", help: "Sobra de cada venda depois dos custos variáveis. Sem ela não calculamos o resultado após custos." })}
          {field("conversionDays", "Prazo médio entre o contato e a venda (dias, opcional)", { help: "Informativo: não altera o cálculo mensal." })}
        </>)}
        {step === 5 && (<div className="space-y-3 text-center"><p className="text-sm text-neutral-600">Tudo pronto. O cálculo considera três cenários: o seu (Base), um mais cauteloso e um mais favorável, com variação de ±{Math.round(config.variation_pct * 100)}% nas taxas, no custo por contato e no ticket.</p>
          <button disabled={busy} onClick={simulate} className="w-full rounded-lg px-4 py-3 text-base font-bold text-white disabled:opacity-60" style={{ background: ACCENT }}>{busy ? "Calculando…" : "Calcular meu diagnóstico"}</button></div>)}

        {step === 6 && sim && r && (<div className="space-y-4">
          <h2 className="text-lg font-black">Seu diagnóstico</h2>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {[target ? ["Faturamento incremental necessário", brl(r.contractedRevenue)] : ["Faturamento contratado esperado", brl(r.contractedRevenue)],
              target ? ["Novas vendas necessárias (inteiras)", num(r.salesWholeNeeded, 0)] : ["Vendas esperadas por mês", num(r.sales, 2)],
              ["Leads estimados", num(r.leads, 0)], ["Investimento em mídia", brl(r.mediaInvestment)], ["CAC de mídia", brl(r.cacMedia)], ["Resultado após custos de aquisição", brl(r.netResult)]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-neutral-50 p-3"><dt className="text-xs text-neutral-500">{k}</dt><dd className={v === "indisponível" ? "text-neutral-400" : "text-base font-bold"}>{v}</dd></div>))}
          </dl>
          {r.overCapacity && <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">Atenção: a meta exige mais vendas por mês do que a sua capacidade informada ({num(r.capacitySales, 0)}). O limite equivale a {brl(r.maxRevenueWithinCapacity)} de faturamento contratado.</p>}
          <div><h3 className="mb-1 text-sm font-bold">Cenários</h3>
            <div className="overflow-x-auto">
<table className="w-full text-xs"><thead><tr className="text-left text-neutral-500"><th></th>{(Object.keys(LABEL) as ScenarioKey[]).map((k) => <th key={k}>{LABEL[k]}</th>)}</tr></thead>
              <tbody>{[["Vendas", (x: Results) => num(target ? x.salesWholeNeeded : x.sales, target ? 0 : 2)], ["Leads", (x: Results) => num(x.leads, 0)], ["Mídia", (x: Results) => brl(x.mediaInvestment)], ["Contratado", (x: Results) => brl(x.contractedRevenue)]].map(([l, f]) => (
                <tr key={l as string} className="border-t"><td className="py-1">{l as string}</td>{(Object.keys(LABEL) as ScenarioKey[]).map((k) => <td key={k}>{(f as (x: Results) => string)(sim.results[k])}</td>)}</tr>))}</tbody></table>
</div></div>
          <div><h3 className="mb-1 text-sm font-bold">Onde está o maior ganho</h3>
            {r.levers.length === 0 ? <p className="text-xs text-neutral-500">Indisponível com os dados informados.</p> : <ul className="list-disc pl-5 text-xs">{r.levers.slice(0, 3).map((l) => <li key={l.key}>{l.label} ({l.change}): {l.metric === "mediaInvestment" ? "reduz a mídia necessária em" : "melhora o resultado em"} {brl(l.benefit)}/mês</li>)}</ul>}
            <p className="mt-1 text-[11px] text-neutral-500">Comparação padronizada, não previsão.</p></div>
          <div className="text-xs text-neutral-600"><h3 className="mb-1 text-sm font-bold text-neutral-900">Fontes</h3>{sim.sources.length === 0 ? <p>Sem referência aprovada aplicada: todos os valores são as suas premissas.</p> : <ul className="list-disc pl-5">{sim.sources.map((s) => <li key={s.metric}>{METRICS[s.metric].label}: {s.value} — dados agregados {s.origin === "OS_CLIENT_DEMAND" ? "operacionais da Qarvon" : "de referência"}, {s.period}, amostra {s.sampleSize ?? "n/i"}, confiança {s.confidence === "HIGH" ? "alta" : s.confidence === "MEDIUM" ? "média" : "baixa"}.</li>)}</ul>}</div>
          {r.warnings.filter((w) => w.code !== "TARGET_ALREADY_MET" || true).length > 0 && <ul className="list-disc pl-5 text-xs text-neutral-600">{r.warnings.map((w, i) => <li key={i}>{w.message}</li>)}</ul>}
          <div className="rounded-lg bg-neutral-50 p-3 text-[11px] text-neutral-600"><p className="mb-1 font-bold">Importante</p><ul className="list-disc pl-4">{CAVEATS.slice(0, 4).map((c) => <li key={c}>{c}</li>)}</ul></div>
          {config.texts.nextSteps && <p className="rounded-lg border p-3 text-sm"><b>Próximos passos:</b> {config.texts.nextSteps}</p>}
        </div>)}

        {step === 7 && (config.capture_enabled ? (report ? (<div className="space-y-3 text-sm"><p className="font-bold">Relatório pronto.</p>
          <a href={report.url} target="_blank" rel="noreferrer" className="block rounded-lg px-4 py-3 text-center font-bold text-white" style={{ background: ACCENT }}>Abrir meu relatório (PDF)</a>
          <p className="text-xs text-neutral-500">Este link é pessoal e expira em 7 dias. Guarde-o: não enviamos e-mail nem mensagem automática.</p></div>) : (<div className="space-y-3">
          <p className="text-sm text-neutral-600">Quer salvar seu diagnóstico? Informe seus dados para gerar um relatório em PDF. Esta etapa é opcional.</p>
          <input placeholder="Seu nome" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} className="w-full rounded-lg border border-neutral-300 px-3 py-3 text-base" />
          <input placeholder="WhatsApp com DDD" inputMode="tel" value={contact.whatsapp} onChange={(e) => setContact({ ...contact, whatsapp: e.target.value })} className="w-full rounded-lg border border-neutral-300 px-3 py-3 text-base" />
          <input placeholder="E-mail (opcional)" inputMode="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} className="w-full rounded-lg border border-neutral-300 px-3 py-3 text-base" />
          {config.notice_text && <p className="text-xs text-neutral-500">{config.notice_text}</p>}
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={contact.consent} onChange={(e) => setContact({ ...contact, consent: e.target.checked })} className="mt-0.5" />Li o aviso de privacidade e autorizo o contato da Qarvon sobre este diagnóstico.</label>
          {config.promotional_option && <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={contact.promotional} onChange={(e) => setContact({ ...contact, promotional: e.target.checked })} className="mt-0.5" />Aceito também receber comunicações promocionais (opcional).</label>}
          <button disabled={busy || contact.name.trim().length < 2 || (!contact.whatsapp.trim() && !contact.email.trim()) || (!!config.notice_text && !contact.consent)} onClick={sendContact} className="w-full rounded-lg px-4 py-3 font-bold text-white disabled:opacity-50" style={{ background: ACCENT }}>{busy ? "Enviando…" : "Gerar meu relatório"}</button></div>)) : <p className="text-sm text-neutral-600">A captura de contato não está disponível no momento.</p>)}

        {step === 8 && (report?.schedulable ? (<div className="space-y-3 text-center"><p className="text-sm text-neutral-600">Escolha um horário para conversar com a Qarvon sobre o seu diagnóstico.</p>
          <button disabled={busy} onClick={schedule} className="w-full rounded-lg px-4 py-3 font-bold text-white" style={{ background: ACCENT }}>Agendar reunião</button></div>) : <p className="text-sm text-neutral-600">{report ? "Recebemos seus dados. A Qarvon entrará em contato se fizer sentido para o seu caso." : "Para agendar, gere antes o seu relatório com seus dados de contato."}</p>)}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </section>

      <nav className="fixed inset-x-0 bottom-0 border-t bg-white p-3"><div className="mx-auto flex max-w-xl gap-2">
        {step > 1 && step !== 6 && <button onClick={() => setStep(step === 7 ? 6 : step - 1)} className="rounded-lg border border-neutral-300 px-4 py-3 text-sm">Voltar</button>}
        {step < 5 && <button disabled={step === 1 && !form.niche} onClick={() => void next(step + 1)} className="flex-1 rounded-lg px-4 py-3 font-bold text-white disabled:opacity-50" style={{ background: ACCENT }}>Continuar</button>}
        {step === 6 && <button onClick={() => void next(7)} className="flex-1 rounded-lg px-4 py-3 font-bold text-white" style={{ background: ACCENT }}>Receber relatório e agendar</button>}
        {step === 7 && <button onClick={() => void next(8)} className="flex-1 rounded-lg border border-neutral-300 px-4 py-3 text-sm">{report ? "Agendar reunião" : "Pular"}</button>}
      </div></nav>
    </main>
  );
}
