import { Card } from "@/components/ui/card";
import { brl, num } from "@/lib/growth/format";
import { RESULT_LABEL } from "@/lib/meta-marketing/results";
import { CLASS_LABEL, WINDOW_LABEL, WINDOWS, type Classification, type Comparison, type Group } from "@/lib/performance/engine";

const TONE: Record<Classification, string> = {
  ABOVE: "bg-accent-subtle text-accent", WITHIN: "bg-accent-subtle text-accent", BELOW: "bg-warning-subtle text-warning", CRITICAL: "bg-danger-subtle text-danger",
  INSUFFICIENT: "bg-surface-muted text-foreground-secondary", STALE: "bg-warning-subtle text-warning", NO_CAMPAIGN: "bg-surface-muted text-foreground-secondary",
};
export const Badge = ({ value }: { value: Classification }) => <span className={`rounded px-2 py-0.5 text-xs font-medium ${TONE[value]}`}>{CLASS_LABEL[value]}</span>;

export const money = (v: number | null, currency: string) => (v === null ? "—" : currency === "BRL" ? brl(v) : `${num(v, 2)} ${currency}`);
const delta = (c: Comparison | null) => (c ? `${c.variationPct > 0 ? "+" : ""}${num(c.variationPct, 1)}%` : "—");
const COST_LABEL = { CONVERSATIONS: "Custo por conversa", LEADS: "CPL", PURCHASES: "Custo por compra" } as const;

export function GroupCard({ group: g, showClient }: { group: Group; showClient?: boolean }) {
  const compare = (label: string, c: Comparison | null, reference: string) => (
    <div className="rounded-md border border-border p-2">
      <p className="text-xs text-foreground-secondary">{label}</p>
      <p className="text-sm">{c ? <>{delta(c)} · {CLASS_LABEL[c.classification]}</> : "não comparável"}</p>
      <p className="text-xs text-foreground-muted">{reference}</p>
    </div>
  );
  const b = g.benchmark;
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{showClient && `${g.clientName} · `}{g.label} <span className="font-normal text-foreground-secondary">· {RESULT_LABEL[g.kind]}{g.niche ? ` · ${g.niche}` : ""}</span></h3>
        <Badge value={g.classification} />
      </div>
      <p className="text-xs text-foreground-secondary">{g.reason}{g.preliminary && " Ontem é preliminar (amostra pequena)."}</p>
      {g.spendWithoutResult && <p className="rounded-md bg-danger-subtle px-2 py-1 text-xs text-danger">Investimento sem nenhum resultado em 7 dias.</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm [&_td]:pr-3 [&_th]:pr-3">
          <thead><tr className="text-left text-xs text-foreground-secondary"><th className="py-1">Período</th><th>Investimento</th><th>{RESULT_LABEL[g.kind]}</th><th>{COST_LABEL[g.kind]}</th>{g.kind === "PURCHASES" && <><th>Receita atribuída</th><th>ROAS</th></>}<th>vs. período anterior</th></tr></thead>
          <tbody>{WINDOWS.map((w) => { const x = g.windows[w]; return (
            <tr key={w} className="border-t border-border-subtle"><td className="py-1">{WINDOW_LABEL[w]}</td><td>{money(x.current.spend, g.currency)}</td><td>{x.current.results ?? "indisponível"}{x.current.partial && " (parcial)"}</td><td>{money(x.current.cost, g.currency)}</td>
              {g.kind === "PURCHASES" && <><td>{money(x.current.revenue, g.currency)}</td><td>{x.current.roas === null ? "—" : `${num(x.current.roas, 2)}x`}</td></>}
              <td>{delta(x.vsHistory)}</td></tr>); })}</tbody>
        </table>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {compare(b?.hypothesis ? "Meta provisória (7 dias)" : "Mercado (7 dias)", g.vsBenchmark, b ? `${money(b.value, g.currency)} · ${b.source} · ${b.referenceDate}${b.stale ? " · VENCIDA" : ""}${b.hypothesis ? " · referência inicial de planejamento, não é média de mercado" : b.approximation ? " · segmento relacionado" : ""}${b.suggestedTarget ? ` · meta operacional sugerida ${money(b.suggestedTarget, g.currency)} (não aplicada)` : ""}` : "sem referência validada")}
        {compare(g.goalSource === "CONTRACT" ? "Meta contratual (7 dias)" : "Meta do cliente (7 dias)", g.vsGoal, g.goalCost ? money(g.goalCost, g.currency) : g.goalRoas ? `ROAS ${num(g.goalRoas, 2)}x` : "sem meta definida")}
        {compare("Histórico do cliente (7 dias)", g.windows.d7.vsHistory, g.windows.d7.previous?.cost != null ? `7 dias anteriores: ${money(g.windows.d7.previous.cost, g.currency)}` : "sem base comparável")}
      </div>
      <p className="text-xs text-foreground-muted">
        {g.kind === "CONVERSATIONS" && "Conversas iniciadas não são leads qualificados. "}{g.kind === "LEADS" && "Leads qualificados não são sincronizados. "}{g.kind === "PURCHASES" && "Compras e receita atribuídas pela Meta, não são vendas confirmadas. "}
        Campanhas: {g.campaigns.length ? g.campaigns.map((c) => c.name).join(", ") : "nenhuma associada"}
      </p>
    </Card>
  );
}
