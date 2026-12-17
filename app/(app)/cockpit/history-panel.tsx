import type { HistoryRow } from "@/lib/cockpit/history";
import type { Unit } from "@/lib/cockpit/types";

function fmt(value: number | null, unit: Unit): string {
  if (value === null) return "—";
  if (unit === "money") return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  if (unit === "percent") return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  return value.toLocaleString("pt-BR");
}
const STATUS_MARK: Record<string, string> = { PARTIAL: " ◐", STALE: " ⏱", UNAVAILABLE: " ✕" };

// Histórico gravado a cada dia em que o cockpit é aberto. "—" = sem dado confiável naquele dia
// (nunca zero); ◐ parcial · ⏱ desatualizado · ✕ indisponível. Valores antigos não são recalculados.
export function HistoryPanel({ rows }: { rows: HistoryRow[] | null }) {
  if (rows === null) return <p className="mt-6 text-xs text-foreground-muted">Histórico indisponível (migration 20270109100000 aplicada?).</p>;
  const dates = [...new Set(rows.map((r) => r.snapshot_date))].slice(-6);
  const keys = [...new Map(rows.map((r) => [r.indicator_key, r.label])).entries()];
  if (dates.length < 2) return <p className="mt-6 text-xs text-foreground-muted">Histórico: a primeira fotografia foi gravada hoje; a tendência aparece a partir do próximo dia de acesso.</p>;
  const cell = (key: string, date: string) => rows.find((r) => r.indicator_key === key && r.snapshot_date === date);
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-sm font-semibold text-foreground">Histórico dos indicadores</h2>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-xs">
          <thead><tr className="border-b border-border bg-background-subtle text-left text-foreground-muted">
            <th className="px-3 py-2">Indicador</th>{dates.map((d) => <th key={d} className="px-3 py-2">{d.slice(8)}/{d.slice(5, 7)}</th>)}
          </tr></thead>
          <tbody>
            {keys.map(([key, label]) => (
              <tr key={key} className="border-b border-border-subtle last:border-0">
                <td className="px-3 py-1.5 text-foreground">{label}</td>
                {dates.map((d) => { const c = cell(key, d); return <td key={d} className="px-3 py-1.5 text-foreground-secondary">{c ? fmt(c.value, c.unit) + (STATUS_MARK[c.status] ?? "") : "—"}</td>; })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
