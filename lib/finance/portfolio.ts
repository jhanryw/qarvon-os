// LTV da carteira. Puro: agrega computeLtv por cliente. Cliente sem histórico
// completo fica FORA das médias (nunca conta como zero).
import { sumMoney, toCents } from "@/lib/finance/calculations";
import { computeLtv, DEFAULT_CUTOFF, relationshipMonths, type LtvRecord } from "@/lib/finance/ltv";
import type { ProjectionEvent } from "@/lib/finance/projection";

export interface PortfolioClient {
  id: string;
  name: string;
  status: "ACTIVE" | "PAUSED" | "CHURNED";
  segment: string | null;
  isInternal: boolean;
  relationshipStartedAt: string | null;
  relationshipEndedAt?: string | null;
}

export interface PortfolioReceipt {
  clientId: string;
  paidAt: string;
  amount: string;
  // rateio registrado do título (categoria de serviço); vazio = não atribuível
  split: Array<{ category: string; amount: string }>;
  titleAmount: string;
}

export interface PortfolioContract {
  client_id: string;
  status: string;
  billing_type: string;
  starts_at: string | null;
  ends_at: string | null;
}

export interface Average {
  value: number | null;
  sample: number; // clientes com histórico completo
  population: number;
}

export interface Portfolio {
  cutoff: string;
  asOf: string;
  accumulatedActive: Average;
  averageActive: Average;
  averageChurned: Average;
  tenureActive: { months: number | null; sample: number; population: number };
  tenureChurned: { months: number | null; sample: number; population: number };
  bySegment: Array<{ segment: string; status: "Ativa" | "Encerrada" } & Average>;
  byService: { rows: Array<{ name: string; amount: number }>; attributed: number; total: number };
  contracted: number;
  concentration: { from: string; total: number; top: Array<{ name: string; share: number; amount: number }>; top5Share: number | null; noClientShare: number | null };
  ltvCac: { value: number | null; sample: number; population: number };
}

const average = (values: number[], population: number): Average => ({
  value: values.length ? Math.round(sumMoney(values) * 100 / values.length) / 100 : null,
  sample: values.length,
  population,
});

export function computePortfolio(input: {
  today: string;
  clients: PortfolioClient[];
  records: Array<LtvRecord & { client_id: string; acquisition_cost?: string | null }>; // mais recente primeiro
  receipts: PortfolioReceipt[];
  contracts: PortfolioContract[];
  events: ProjectionEvent[];
  // receita por competência dos últimos 12 meses
  revenue: Array<{ clientId: string | null; amount: string }>;
  revenueFrom: string;
}): Portfolio {
  const { today } = input;
  const commercial = input.clients.filter((c) => !c.isInternal);
  const rows = commercial.map((client) => {
    const record = input.records.find((r) => r.client_id === client.id) ?? null;
    const contracts = input.contracts.filter((c) => c.client_id === client.id);
    const starts = contracts.filter((c) => c.status !== "DRAFT" && c.starts_at).map((c) => c.starts_at!).sort();
    const start = client.relationshipStartedAt ?? starts[0] ?? null;
    const cutoff = record?.cutoff_date ?? DEFAULT_CUTOFF;
    // completo: histórico informado, ou relacionamento iniciado depois do marco
    const complete = !!record || (!!start && start >= cutoff);
    const receipts = input.receipts.filter((r) => r.clientId === client.id);
    const ltv = computeLtv({
      record,
      receipts: receipts.map((r) => ({ paid_at: r.paidAt, amount: r.amount })),
      events: [],
      contracts,
      horizonEnd: today,
    });
    // encerrado: fim = último término de contrato; sem isso, permanência desconhecida
    const end = client.status === "CHURNED" ? client.relationshipEndedAt ?? (contracts.map((c) => c.ends_at).filter(Boolean) as string[]).sort().at(-1) : today;
    const tenure = start && end ? relationshipMonths(start, end) : null;
    const cac = record?.acquisition_cost ? Number(record.acquisition_cost) : 0;
    return { client, complete, total: ltv.total, tenure, cac, cutoff, receipts };
  });

  const active = rows.filter((r) => r.client.status !== "CHURNED");
  const churned = rows.filter((r) => r.client.status === "CHURNED");
  const totals = (group: typeof rows) => group.filter((r) => r.complete).map((r) => r.total);
  const tenure = (group: typeof rows) => {
    const known = group.map((r) => r.tenure).filter((v): v is number => v !== null);
    return {
      months: known.length ? Math.round((known.reduce((a, b) => a + b, 0) / known.length) * 10) / 10 : null,
      sample: known.length,
      population: group.length,
    };
  };

  const segments = [...new Set(commercial.map((c) => c.segment?.trim() || "Sem nicho"))].sort();
  const bySegment = segments.flatMap((segment) =>
    ([["Ativa", active], ["Encerrada", churned]] as const).flatMap(([status, group]) => {
      const members = group.filter((r) => (r.client.segment?.trim() || "Sem nicho") === segment);
      return members.length ? [{ segment, status, ...average(totals(members), members.length) }] : [];
    }),
  );

  // modalidade: rateia o recebimento pelo rateio registrado; a soma das partes
  // nunca passa do valor recebido
  const services = new Map<string, number>();
  let attributed = 0;
  let received = 0;
  for (const row of rows) {
    for (const receipt of row.receipts) {
      if (receipt.paidAt < row.cutoff) continue;
      const cents = toCents(receipt.amount);
      received += cents;
      const splitTotal = receipt.split.reduce((t, s) => t + toCents(s.amount), 0);
      if (!receipt.split.length || splitTotal !== toCents(receipt.titleAmount)) continue;
      let left = cents;
      receipt.split.forEach((part, index) => {
        const share = index === receipt.split.length - 1 ? left : Math.round((cents * toCents(part.amount)) / splitTotal);
        left -= share;
        services.set(part.category, (services.get(part.category) ?? 0) + share);
      });
      attributed += cents;
    }
  }

  const internal = new Set(input.clients.filter((c) => c.isInternal).map((c) => c.id));
  const revenue = input.revenue.filter((r) => !r.clientId || !internal.has(r.clientId));
  const revenueTotal = revenue.reduce((t, r) => t + toCents(r.amount), 0);
  const perClient = new Map<string, number>();
  for (const r of revenue) if (r.clientId) perClient.set(r.clientId, (perClient.get(r.clientId) ?? 0) + toCents(r.amount));
  const top = [...perClient]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, cents]) => ({ name: commercial.find((c) => c.id === id)?.name ?? "Cliente", amount: cents / 100, share: cents / revenueTotal }));
  const noClient = revenue.filter((r) => !r.clientId).reduce((t, r) => t + toCents(r.amount), 0);

  const withCac = rows.filter((r) => r.complete && r.cac > 0);

  return {
    cutoff: DEFAULT_CUTOFF,
    asOf: today,
    accumulatedActive: { ...average(totals(active), active.length), value: totals(active).length ? sumMoney(totals(active)) : null },
    averageActive: average(totals(active), active.length),
    averageChurned: average(totals(churned), churned.length),
    tenureActive: tenure(active),
    tenureChurned: tenure(churned),
    bySegment,
    byService: {
      rows: [...services].map(([name, cents]) => ({ name, amount: cents / 100 })).sort((a, b) => b.amount - a.amount),
      attributed: attributed / 100,
      total: received / 100,
    },
    contracted: sumMoney(
      input.events.filter((e) => e.source === "CONTRACT" && !e.overdue && !internal.has(e.clientId ?? "")).map((e) => e.amount),
    ),
    concentration: {
      from: input.revenueFrom,
      total: revenueTotal / 100,
      top,
      top5Share: revenueTotal ? top.reduce((t, c) => t + c.share, 0) : null,
      noClientShare: revenueTotal ? noClient / revenueTotal : null,
    },
    ltvCac: {
      value: withCac.length
        ? Math.round((sumMoney(withCac.map((r) => r.total)) / sumMoney(withCac.map((r) => r.cac))) * 100) / 100
        : null,
      sample: withCac.length,
      population: rows.length,
    },
  };
}
