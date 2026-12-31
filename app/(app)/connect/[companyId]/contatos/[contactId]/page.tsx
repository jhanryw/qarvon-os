import { notFound } from "next/navigation";
import { can } from "@/lib/auth/permissions";
import { must } from "@/lib/connect/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { consentAction, deleteContactAction, eventAction, saveContactAction } from "../../../actions";
import { ContactFields } from "../../../contact-fields";
import { loadCompany } from "../../../server";
import { Badge, Field, Flash, Hidden, Section, Table, when, type Search } from "../../../ui";

export default async function ContactPage({ params, searchParams }: { params: Promise<{ companyId: string; contactId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { companyId, contactId } = await params;
  const { company, deps, profile } = await loadCompany(companyId, "connect.use");
  const c = /^[0-9a-f-]{36}$/i.test(contactId) ? (await deps.db.from("connect_contacts").select("*").eq("id", contactId).eq("company_id", company.id).maybeSingle()).data : null;
  if (!c) notFound();
  const [consents, events, messages] = await Promise.all([
    must(deps.db.from("connect_consents").select("*").eq("company_id", company.id).eq("contact_id", c.id).order("id", { ascending: false }).limit(30), "consents"),
    must(deps.db.from("connect_contact_events").select("*").eq("company_id", company.id).eq("contact_id", c.id).order("occurred_at", { ascending: false }).limit(30), "events"),
    must(deps.db.from("connect_messages").select("*").eq("company_id", company.id).eq("contact_id", c.id).order("created_at", { ascending: false }).limit(30), "messages"),
  ]);
  const base = { company: company.id, back: `/connect/${company.id}/contatos/${c.id}`, id: c.id };
  const custom = Object.entries(c.custom_fields).map(([k, v]) => `${k}=${v}`).join("\n");
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title={c.name ?? "(sem nome)"} hint={`${c.phone ?? c.bsuid} · origem ${c.source} · ${c.purchase_count} compra(s), total ${Number(c.purchase_total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`}>
        <form action={saveContactAction} className="grid gap-3 md:grid-cols-3">
          <Hidden {...base} />
          <ContactFields c={c} />
          <Field label="Campos personalizados (chave=valor, um por linha)" className="md:col-span-3"><Textarea name="custom" rows={3} defaultValue={custom} /></Field>
          <div className="md:col-span-3"><Button>Salvar</Button></div>
        </form>
      </Section>
      <Section title="Consentimento por finalidade" hint={c.opted_out_at ? `Descadastrado em ${when(c.opted_out_at, company.timezone)}` : undefined}>
        {(["MARKETING", "UTILITY"] as const).map((purpose) => {
          const granted = purpose === "MARKETING" ? c.consent_marketing : c.consent_utility;
          return (
            <form key={purpose} action={consentAction} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <Hidden {...base} purpose={purpose} granted={granted ? "0" : "1"} />
              <span className="w-40">{purpose === "MARKETING" ? "Marketing" : "Avisos de serviço"}: <strong>{granted ? "autorizado" : "não autorizado"}</strong></span>
              {!granted && <Input name="evidence" required placeholder="Como foi autorizado" aria-label="Evidência" className="max-w-xs" />}
              <Button variant="secondary">{granted ? "Revogar" : "Registrar autorização"}</Button>
            </form>
          );
        })}
        <Table head={["Quando", "Finalidade", "Situação", "Origem", "Evidência"]} empty="Sem registros." rows={consents.map((x) => [when(x.created_at, company.timezone), x.purpose, x.granted ? "autorizou" : "revogou", x.source, x.evidence ?? ""])} />
      </Section>
      <Section title="Eventos" hint="Vendas, pagamentos e outros fatos que alimentam segmentos e automações.">
        <form action={eventAction} className="mb-3 flex flex-wrap items-end gap-2">
          <Hidden {...base} />
          <Field label="Evento"><Select name="type"><option value="sale.created">Nova venda</option><option value="sale.confirmed">Venda confirmada</option><option value="payment.confirmed">Pagamento confirmado</option><option value="cancellation">Cancelamento</option></Select></Field>
          <Field label="Valor (vendas)"><Input name="amount" inputMode="decimal" /></Field>
          <Button variant="secondary">Registrar</Button>
        </form>
        <Table head={["Quando", "Tipo"]} rows={events.map((e) => [when(e.occurred_at, company.timezone), e.type])} />
      </Section>
      <Section title="Histórico de mensagens">
        <Table head={["Quando", "Sentido", "Mensagem", "Situação"]} rows={messages.map((m) => [when(m.created_at, company.timezone), m.direction === "IN" ? "Recebida" : "Enviada", m.body ?? m.template_name ?? m.type, <Badge key="s" value={m.status} />])} />
      </Section>
      {can(profile.role, "connect.manage") && (
        <Section title="Excluir dados" hint="Remove o contato, mensagens e conversas. A supressão é mantida para não voltar a receber marketing.">
          <form action={deleteContactAction} className="flex gap-2"><Hidden {...base} back={`/connect/${company.id}/contatos`} /><Input name="confirm" placeholder="Digite EXCLUIR" aria-label="Confirmação de exclusão" className="w-48" /><Button variant="danger">Excluir contato</Button></form>
        </Section>
      )}
    </div>
  );
}
