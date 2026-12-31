import { must } from "@/lib/connect/db";
import { loadCompany } from "../server";
import { Flash, Section, Table, type Search } from "../ui";

interface Metrics {
  contacts: number; campaigns: number; active_automations: number; opt_outs: number; replies: number; reply_contacts: number; recipients: number;
  by_number: Array<{ number_id: string; accepted: number; delivered: number; read: number; failed: number; unknown: number; billable: number }>;
}
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");

export default async function Dashboard({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps } = await loadCompany((await params).companyId);
  const days = [7, 30, 90].includes(Number(q.dias)) ? Number(q.dias) : 30;
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const [metrics, numbers, campaigns] = await Promise.all([
    must(deps.db.rpc("connect_metrics", { p_company: company.id, p_from: from.toISOString(), p_to: to.toISOString() }), "metrics"),
    must(deps.db.from("connect_numbers").select("id,display_phone_number,verified_name").eq("company_id", company.id), "numbers"),
    must(deps.db.from("connect_campaigns").select("id,name,recipient_count,unit_cost,status").eq("company_id", company.id).order("created_at", { ascending: false }).limit(20), "campaigns"),
  ]);
  const m = metrics as unknown as Metrics;
  const sum = (k: "accepted" | "delivered" | "read" | "failed" | "billable") => m.by_number.reduce((t, x) => t + x[k], 0);
  const cards: [string, string | number][] = [
    ["Contatos", m.contacts], ["Campanhas", m.campaigns], ["Automações ativas", m.active_automations], ["Aceitas pela Meta", sum("accepted")],
    ["Entregues", sum("delivered")], ["Lidas", sum("read")], ["Falhas", sum("failed")], ["Respostas", m.replies], ["Descadastros", m.opt_outs],
    ["Taxa de entrega", pct(sum("delivered"), sum("accepted"))], ["Taxa de resposta", pct(m.reply_contacts, m.recipients)], ["Cobráveis (Meta)", sum("billable")],
  ];
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <p className="flex gap-3 text-sm">{[7, 30, 90].map((d) => <a key={d} href={`?dias=${d}`} className={d === days ? "font-semibold text-foreground" : "text-foreground-muted underline"}>{d} dias</a>)}</p>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map(([label, value]) => <div key={label} className="rounded-lg border border-border bg-surface p-3"><dt className="text-xs text-foreground-muted">{label}</dt><dd className="text-xl font-semibold text-foreground">{value}</dd></div>)}
      </dl>
      <Section title="Por número" hint="Aceitas, entregues, lidas, falhas e cobráveis são confirmações da Meta.">
        <Table head={["Número", "Aceitas", "Entregues", "Lidas", "Falhas", "Incertas", "Cobráveis"]} empty="Sem envios no período."
          rows={m.by_number.map((r) => { const n = numbers.find((x) => x.id === r.number_id); return [n?.display_phone_number ?? n?.verified_name ?? "—", r.accepted, r.delivered, r.read, r.failed, r.unknown, r.billable]; })} />
      </Section>
      <Section title="Custo estimado por campanha" hint="Estimativa: destinatários × custo unitário que você informou. Não é a fatura da Meta.">
        <Table head={["Campanha", "Destinatários", "Estimado"]} rows={campaigns.map((c) => [c.name, c.recipient_count, c.unit_cost == null ? "sem custo informado" : (c.recipient_count * Number(c.unit_cost)).toLocaleString("pt-BR", { minimumFractionDigits: 2 })])} />
      </Section>
    </div>
  );
}
