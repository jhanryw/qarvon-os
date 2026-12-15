import type { AcqRow } from "@/lib/public-forms/analytics";
import type { BenchmarkMetric } from "@/lib/growth/benchmarks";

// Candidatos a benchmark derivados dos dados reais do OS (Forms + tráfego + CRM), a partir das MESMAS
// contagens do dashboard de aquisição (forms_acquisition). Sem amostra mínima ou sem dado confiável => indisponível.
export const MIN_SAMPLE = 30; // denominador mínimo para taxas e CPL
export const MIN_SAMPLE_TICKET = 10;

export interface Candidate {
  metric: BenchmarkMetric; available: boolean; value: number | null; sampleSize: number; confidence: "LOW" | "MEDIUM" | "HIGH" | null;
  definition: string; reason?: string; counts: Record<string, number | string | null>;
}

const confidence = (n: number): "LOW" | "MEDIUM" | "HIGH" => (n >= 200 ? "HIGH" : n >= 100 ? "MEDIUM" : "LOW");
const r4 = (n: number) => Math.round(n * 10000) / 10000;

export function candidatesFromRow(row: AcqRow | null, currencies: string[], currency = "BRL"): Candidate[] {
  const mk = (metric: BenchmarkMetric, definition: string, num: number | null, den: number, min: number, counts: Candidate["counts"], blocker?: string): Candidate => {
    if (!row) return { metric, available: false, value: null, sampleSize: 0, confidence: null, definition, reason: "Sem sessões no período.", counts };
    if (blocker) return { metric, available: false, value: null, sampleSize: den, confidence: null, definition, reason: blocker, counts };
    if (den < min) return { metric, available: false, value: null, sampleSize: den, confidence: null, definition, reason: `Amostra insuficiente (${den} < ${min}).`, counts };
    if (num === null) return { metric, available: false, value: null, sampleSize: den, confidence: null, definition, reason: "Dado indisponível.", counts };
    return { metric, available: true, value: r4(num / den), sampleSize: den, confidence: confidence(den), definition, counts };
  };
  const r = row;
  const spend = r?.spend == null ? null : Number(r.spend);
  let cplBlocker: string | undefined;
  if (r) {
    if (r.spend_mixed_currency || currencies.length > 1) cplBlocker = "Gasto em mais de uma moeda no período.";
    else if (currencies.length === 1 && currencies[0] !== currency) cplBlocker = `Gasto em ${currencies[0]}, incompatível com ${currency}.`;
    else if (spend === null) cplBlocker = "Sem gasto de mídia vinculado às campanhas do formulário.";
    else if (r.unmatched_campaign_sessions > 0) cplBlocker = `${r.unmatched_campaign_sessions} sessão(ões) com campanha sem vínculo: gasto parcial.`;
  }
  const identified = r?.identified ?? 0, qualified = r?.qualified ?? 0, scheduled = r?.scheduled ?? 0;
  const held = (r?.attended ?? 0) + (r?.no_show ?? 0);
  return [
    mk("CPL", "Gasto de mídia vinculado ÷ contatos identificados (WhatsApp válido) em sessões do formulário.", spend, identified, MIN_SAMPLE, { spend: r?.spend ?? null, identified }, cplBlocker),
    mk("QUALIFICATION_RATE", "Sessões qualificadas ÷ contatos identificados.", qualified, identified, MIN_SAMPLE, { qualified, identified }),
    mk("SCHEDULING_RATE", "Leads com agendamento confirmado ÷ sessões qualificadas.", scheduled, qualified, MIN_SAMPLE, { scheduled, qualified }),
    mk("SHOW_RATE", "Reuniões com comparecimento ÷ reuniões com presença registrada (compareceu + não compareceu).", r?.attended ?? 0, held, MIN_SAMPLE, { attended: r?.attended ?? 0, no_show: r?.no_show ?? 0 }),
    mk("CLOSE_RATE", "Contratos ganhos ÷ reuniões com comparecimento.", r?.won ?? 0, r?.attended ?? 0, MIN_SAMPLE, { won: r?.won ?? 0, attended: r?.attended ?? 0 }),
    ((): Candidate => {
      const n = r?.sold_n ?? 0, sold = r?.sold == null ? null : Number(r.sold);
      if (!r || n < MIN_SAMPLE_TICKET || sold === null) return { metric: "AVG_TICKET", available: false, value: null, sampleSize: n, confidence: null, definition: "Valor total (TCV) ÷ negócios ganhos com valor informado.", reason: `Amostra insuficiente (${n} < ${MIN_SAMPLE_TICKET}).`, counts: { sold_n: n } };
      return { metric: "AVG_TICKET", available: true, value: Math.round((sold / n) * 100) / 100, sampleSize: n, confidence: n >= 50 ? "MEDIUM" : "LOW", definition: "Valor total (TCV) ÷ negócios ganhos com valor informado.", counts: { sold, sold_n: n } };
    })(),
  ];
}
