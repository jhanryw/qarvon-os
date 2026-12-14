import type { Average, Portfolio } from "@/lib/finance/portfolio";

const money = (v: number | null) => (v === null ? "Sem dados" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const percent = (v: number | null) => (v === null ? "Sem dados" : `${(v * 100).toFixed(1).replace(".", ",")}%`);
const coverage = (a: { sample: number; population: number }) => `amostra: ${a.sample} de ${a.population} clientes`;
const months = (v: number | null) => (v === null ? "Sem dados" : `${String(v).replace(".", ",")} meses`);

function Item({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-md border border-border bg-surface p-3">
      <p className="text-xs text-foreground-muted">{label}</p>
      <p className="text-base font-semibold text-foreground">{value}</p>
      <p className="text-xs text-foreground-muted">{hint}</p>
    </div>
  );
}

export function PortfolioPanel({ data }: { data: Portfolio }) {
  const day = (v: string) => v.split("-").reverse().join("/");
  const avg = (a: Average) => money(a.value);
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Carteira e LTV</h2>
        <p className="text-xs text-foreground-muted">
          Posição em {day(data.asOf)}. LTV = histórico informado + recebido desde {day(data.cutoff)} (ou o corte do cliente).
          Entram nas médias só clientes com histórico informado ou iniciados após o corte. Contas internas fora.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Item label="LTV acumulado, carteira ativa" value={avg(data.accumulatedActive)} hint={coverage(data.accumulatedActive)} />
        <Item label="LTV médio, ativos" value={avg(data.averageActive)} hint={coverage(data.averageActive)} />
        <Item label="LTV médio, encerrados" value={avg(data.averageChurned)} hint={coverage(data.averageChurned)} />
        <Item label="Receita futura contratada" value={money(data.contracted)} hint="próximos 365 dias, não vencida" />
        <Item label="Permanência média, ativos" value={months(data.tenureActive.months)} hint={coverage(data.tenureActive)} />
        <Item label="Permanência média, encerrados" value={months(data.tenureChurned.months)} hint={coverage(data.tenureChurned)} />
        <Item label="LTV/CAC" value={data.ltvCac.value === null ? "Sem CAC registrado" : `${String(data.ltvCac.value).replace(".", ",")}×`} hint={coverage(data.ltvCac)} />
        <Item label="Concentração: 5 maiores" value={percent(data.concentration.top5Share)} hint={`receita por competência desde ${day(data.concentration.from)}`} />
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="rounded-md border border-border bg-surface p-3 text-sm">
          <p className="mb-2 font-medium text-foreground">LTV médio por nicho</p>
          {data.bySegment.map((r) => (
            <p key={r.segment + r.status} className="flex justify-between gap-2 text-foreground-secondary">
              <span>{r.segment} · {r.status.toLowerCase()} ({r.sample}/{r.population})</span>
              <span>{money(r.value)}</span>
            </p>
          ))}
          {data.bySegment.length === 0 && <p className="text-foreground-muted">Sem clientes.</p>}
        </div>
        <div className="rounded-md border border-border bg-surface p-3 text-sm">
          <p className="mb-2 font-medium text-foreground">Recebido por modalidade</p>
          {data.byService.rows.map((r) => (
            <p key={r.name} className="flex justify-between gap-2 text-foreground-secondary">
              <span>{r.name}</span>
              <span>{money(r.amount)}</span>
            </p>
          ))}
          <p className="mt-2 text-xs text-foreground-muted">
            Atribuídos {money(data.byService.attributed)} de {money(data.byService.total)} recebidos no sistema (sem o histórico
            informado, que não tem modalidade).
          </p>
        </div>
        <div className="rounded-md border border-border bg-surface p-3 text-sm">
          <p className="mb-2 font-medium text-foreground">Concentração de receita</p>
          {data.concentration.top.map((c) => (
            <p key={c.name} className="flex justify-between gap-2 text-foreground-secondary">
              <span>{c.name}</span>
              <span>{percent(c.share)}</span>
            </p>
          ))}
          <p className="mt-2 text-xs text-foreground-muted">
            Sobre {money(data.concentration.total)}; {percent(data.concentration.noClientShare)} sem cliente.
          </p>
        </div>
      </div>
    </section>
  );
}
