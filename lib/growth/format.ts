// Formatação compartilhada (interface interna, relatório e futura calculadora pública). "indisponível" nunca vira zero.
export const UNAVAILABLE = "indisponível";
export const brl = (v: number | null) => (v === null ? UNAVAILABLE : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
export const num = (v: number | null, d = 1) => (v === null ? UNAVAILABLE : v.toLocaleString("pt-BR", { maximumFractionDigits: d }));
export const pct = (v: number | null) => (v === null ? UNAVAILABLE : `${Math.round(v * 1000) / 10}%`);
