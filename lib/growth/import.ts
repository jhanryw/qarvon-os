// Importação em lote de referências (CSV ou JSON). Puro: validação linha a linha; nada é completado ou estimado,
// exceto o ponto médio quando só a faixa é informada — e isso fica marcado.
import { benchmarkInputSchema, CONVERSION_TYPES, METRICS, type Niche } from "@/lib/growth/benchmarks";
import { normalize, slugify } from "@/lib/growth/niches";

export const COLUMNS = ["niche", "category", "sub_niche", "business_model", "platform", "objective", "conversion_type", "region", "currency", "metric", "value", "value_low", "value_high",
  "source", "source_url", "source_kind", "origin_class", "period_start", "period_end", "reference_date", "sample_size", "methodology", "confidence", "metric_definition", "lead_definition", "is_approximation"] as const;
export const MAX_ROWS = 1000;

export function parseCsv(text: string): Array<Record<string, string>> {
  const src = text.replace(/^﻿/, "");
  const first = src.slice(0, src.indexOf("\n") + 1 || src.length);
  const sep = first.split(";").length > first.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  const [header, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!header) return [];
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim().toLowerCase(), (r[i] ?? "").trim()])));
}

function number(v: unknown): number | null | typeof NaN {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "number") return v;
  const s = String(v).replace(/r\$|%|\s/gi, "");
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
}

export interface ImportRow { line: number; payload?: Record<string, unknown>; error?: string; newNiche?: boolean }

export function buildImport(records: Array<Record<string, unknown>>, niches: Array<Pick<Niche, "name" | "slug" | "synonyms">>): ImportRow[] {
  return records.map((r, i): ImportRow => {
    const line = i + 1;
    const text = (k: string) => String(r[k] ?? "").trim();
    const wanted = normalize(text("niche"));
    const known = niches.find((n) => normalize(n.name) === wanted || n.slug === wanted) ?? niches.find((n) => n.synonyms.some((s) => normalize(s) === wanted));
    if (!wanted) return { line, error: "Nicho vazio." };
    if (!known && !text("category")) return { line, error: `Nicho "${text("niche")}" não catalogado: informe a coluna category para criá-lo.` };
    const metric = text("metric").toUpperCase() as keyof typeof METRICS;
    if (!METRICS[metric]) return { line, error: `Métrica desconhecida: "${text("metric")}".` };
    // taxas são informadas em porcentagem (ex.: 12,5)
    const scale = (v: number | null) => (v === null || METRICS[metric].kind !== "rate" ? v : Math.round((v / 100) * 1e6) / 1e6);
    const [value, low, high] = ["value", "value_low", "value_high"].map((k) => scale(number(r[k])));
    if ([value, low, high].some((v) => Number.isNaN(v))) return { line, error: "Valor numérico inválido." };
    const midpoint = value === null && low !== null && high !== null;
    if (value === null && !midpoint) return { line, error: "Informe value ou a faixa completa (value_low e value_high)." };
    const conversion = text("conversion_type").toUpperCase();
    if (conversion && !(conversion in CONVERSION_TYPES)) return { line, error: `conversion_type desconhecido: "${conversion}".` };
    const sample = number(r.sample_size);
    const parsed = benchmarkInputSchema.safeParse({
      niche: known?.name ?? text("niche"), sub_niche: text("sub_niche"), business_model: text("business_model"), platform: text("platform"), objective: text("objective"),
      conversion_type: conversion || null, region: text("region"), currency: (text("currency") || "BRL").toUpperCase(), metric,
      value: midpoint ? Math.round(((low! + high!) / 2) * 1e4) / 1e4 : value, value_low: low, value_high: high, is_midpoint: midpoint,
      is_approximation: ["1", "true", "sim"].includes(normalize(text("is_approximation"))),
      source: text("source"), source_url: text("source_url"), source_kind: text("source_kind").toUpperCase() || "MARKET_RESEARCH", origin_class: text("origin_class").toUpperCase() || "EXTERNAL_MARKET",
      period_start: text("period_start") || null, period_end: text("period_end") || null, reference_date: text("reference_date"),
      sample_size: sample, methodology: text("methodology"), confidence: text("confidence").toUpperCase() || "LOW",
      metric_definition: text("metric_definition"), lead_definition: text("lead_definition"),
    });
    if (!parsed.success) { const e = parsed.error.issues[0]; return { line, error: `${e.path.join(".")}: ${e.message}` }; }
    return { line, newNiche: !known, payload: { ...parsed.data, ...(known ? {} : { category: text("category"), niche_slug: slugify(text("niche")) }) } };
  });
}

export function parseImport(text: string): Array<Record<string, unknown>> {
  if (/^\s*\[/.test(text)) {
    const data: unknown = JSON.parse(text);
    return Array.isArray(data) ? data.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : [];
  }
  return parseCsv(text);
}

const cell = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
// Exporta no mesmo formato do modelo (taxas em %), permitindo editar e reimportar.
export function toCsv(rows: Array<Record<string, unknown>>): string {
  const pct = (r: Record<string, unknown>, k: string) => {
    const v = r[k];
    if (v === null || v === undefined || v === "" || !["value", "value_low", "value_high"].includes(k)) return v;
    return String(METRICS[r.metric as keyof typeof METRICS]?.kind === "rate" ? Math.round(Number(v) * 1e6) / 1e4 : Number(v)).replace(".", ",");
  };
  return [COLUMNS.join(";"), ...rows.map((r) => COLUMNS.map((k) => cell(pct(r, k))).join(";"))].join("\n") + "\n";
}
