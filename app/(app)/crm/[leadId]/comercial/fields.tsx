"use client";

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function Field({ id, label, value, onChange, hint, area }: { id: string; label: string; value: string; onChange: (v: string) => void; hint?: string; area?: boolean }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {area ? <Textarea id={id} rows={3} value={value} onChange={(e) => onChange(e.target.value)} />
        : <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />}
      {hint && <p className="mt-0.5 text-xs text-foreground-muted">{hint}</p>}
    </div>
  );
}

// "1.234,56" -> 1234.56; vazio -> null (nunca zero presumido)
export const toNumber = (v: string): number | null => {
  const s = v.trim().replace(/\s|R\$|%/g, "");
  if (!s) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : null;
};
export const brl = (n: number | null) => (n === null ? "N/D" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
export const pct = (n: number | null) => (n === null ? "N/D" : `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
export const num = (n: number | null) => (n === null ? "N/D" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
