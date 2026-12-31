import { notFound } from "next/navigation";
import { actionMessage, loadCompany } from "../../../server";
import { campaignReport, estimateCampaign } from "@/lib/connect/campaigns";
import { must } from "@/lib/connect/db";
import { Button } from "@/components/ui/button";
import { campaignAction } from "../../../actions";
import { Badge, Flash, Hidden, Section, Table, when, type Search } from "../../../ui";

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ companyId: string; campaignId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { companyId, campaignId } = await params;
  const { company, deps } = await loadCompany(companyId);
  const c = /^[0-9a-f-]{36}$/i.test(campaignId) ? (await deps.db.from("connect_campaigns").select("*").eq("id", campaignId).eq("company_id", company.id).maybeSingle()).data : null;
  if (!c) notFound();
  let estimate: Awaited<ReturnType<typeof estimateCampaign>> | null = null;
  let problem = "";
  if (c.status === "DRAFT") try { estimate = await estimateCampaign(deps, company, c.id); } catch (error) { problem = actionMessage(error); }
  const report = await campaignReport(deps, company.id, c.id);
  const recipients = await must(deps.db.from("connect_campaign_recipients").select("*").eq("company_id", company.id).eq("campaign_id", c.id).limit(100), "recipients");
  const messages = recipients.length ? await must(deps.db.from("connect_messages").select("id,contact_id,status,error_message").eq("company_id", company.id).eq("campaign_id", c.id).limit(1000), "messages") : [];
  const names = recipients.length ? await must(deps.db.from("connect_contacts").select("id,name,phone").eq("company_id", company.id).in("id", recipients.map((r) => r.contact_id)), "names") : [];
  const base = { company: company.id, back: `/connect/${company.id}/campanhas/${c.id}`, id: c.id };
  const op = (value: string, label: string, variant: "secondary" | "danger" = "secondary") => <form action={campaignAction}><Hidden {...base} op={value} /><Button variant={variant}>{label}</Button></form>;
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title={c.name} hint={c.scheduled_at ? `Programada para ${when(c.scheduled_at, company.timezone)}` : undefined} actions={<Badge value={c.status} />}>
        {c.last_error && <p className="mb-2 text-sm text-danger">{c.last_error}</p>}
        {problem && <p className="mb-2 text-sm text-danger">{problem}</p>}
        {estimate && (
          <div className="mb-3 space-y-1 text-sm">
            <p>Segmento: <strong>{estimate.segment}</strong> · elegíveis: <strong>{estimate.eligible}</strong> · serão enviados até <strong>{estimate.planned}</strong></p>
            <p>Custo estimado: <strong>{estimate.estimatedCost == null ? "sem custo informado" : estimate.estimatedCost.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong> <span className="text-foreground-muted">(estimativa sua, não é a fatura)</span></p>
            {estimate.preview && <p className="whitespace-pre-wrap rounded-md bg-background-subtle p-3">{estimate.preview}</p>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {c.status === "DRAFT" && <form action={campaignAction} className="flex flex-wrap items-center gap-2"><Hidden {...base} op="start" /><label className="flex items-center gap-1 text-sm"><input type="checkbox" name="confirm" required /> Conferi público, mensagem e custo</label><Button>{c.scheduled_at ? "Programar" : "Iniciar envio"}</Button></form>}
          {(c.status === "PROCESSING" || c.status === "SCHEDULED") && op("pause", "Pausar")}
          {c.status === "PAUSED" && op("resume", "Retomar")}
          {["DRAFT", "SCHEDULED", "PROCESSING", "PAUSED"].includes(c.status) && op("cancel", "Cancelar campanha", "danger")}
        </div>
      </Section>
      <Section title="Resultado">
        <Table head={["Na fila", "Aceitas", "Entregues", "Lidas", "Falhas", "Incertas", "Ignorados"]} rows={[[report.queued, report.accepted, report.delivered, report.read, report.failed, report.unknown, report.skipped]]} />
      </Section>
      <Section title="Destinatários" hint="Primeiros 100.">
        <Table head={["Contato", "Situação", "Motivo"]} rows={recipients.map((r) => {
          const contact = names.find((n) => n.id === r.contact_id), m = messages.find((x) => x.id === r.message_id);
          return [contact?.name ?? contact?.phone ?? "—", m ? <Badge key="s" value={m.status} /> : r.status, m?.error_message ?? r.skip_reason ?? ""];
        })} />
      </Section>
    </div>
  );
}
