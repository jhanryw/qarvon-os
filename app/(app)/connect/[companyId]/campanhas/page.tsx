import Link from "next/link";
import { must } from "@/lib/connect/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createCampaignAction } from "../../actions";
import { loadCompany } from "../../server";
import { Badge, Field, Flash, Hidden, Section, Table, when, type Search } from "../../ui";

export default async function Campaigns({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps } = await loadCompany((await params).companyId);
  const [campaigns, numbers, templates, segments] = await Promise.all([
    must(deps.db.from("connect_campaigns").select("*").eq("company_id", company.id).order("created_at", { ascending: false }).limit(100), "campaigns"),
    must(deps.db.from("connect_numbers").select("*").eq("company_id", company.id).eq("status", "ACTIVE"), "numbers"),
    must(deps.db.from("connect_templates").select("*").eq("company_id", company.id).eq("status", "APPROVED").is("archived_at", null), "templates"),
    must(deps.db.from("connect_segments").select("id,name").eq("company_id", company.id), "segments"),
  ]);
  const base = `/connect/${company.id}/campanhas`;
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title="Campanhas">
        <Table head={["Nome", "Situação", "Destinatários", "Programada"]} empty="Nenhuma campanha."
          rows={campaigns.map((c) => [<Link key="n" href={`${base}/${c.id}`} className="font-medium text-accent-strong hover:underline">{c.name}</Link>, <Badge key="s" value={c.status} />, c.recipient_count, when(c.scheduled_at, company.timezone)])} />
      </Section>
      <Section title="Nova campanha" hint="Salvar cria um rascunho. Nada é enviado até você conferir a estimativa e confirmar o início.">
        <form action={createCampaignAction} className="grid gap-3 md:grid-cols-3">
          <Hidden company={company.id} back={base} />
          <Field label="Nome"><Input name="name" required /></Field>
          <Field label="Número"><Select name="number_id" required>{numbers.map((n) => <option key={n.id} value={n.id}>{n.display_phone_number ?? n.phone_number_id}</option>)}</Select></Field>
          <Field label="Template aprovado"><Select name="template_id" required>{templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language}, {t.category})</option>)}</Select></Field>
          <Field label="Segmento"><Select name="segment_id" required>{segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="API de envio"><Select name="channel"><option value="CLOUD">Cloud API</option><option value="MARKETING">Marketing Messages API</option></Select></Field>
          <Field label={`Agendar (${company.timezone})`}><Input type="datetime-local" name="scheduled_at" /></Field>
          <Field label="Variáveis do corpo, uma por linha (contact.name, custom.campo ou texto)" className="md:col-span-3"><Textarea name="variables" rows={3} /></Field>
          <Field label="Link da mídia do cabeçalho"><Input name="header_link" type="url" /></Field>
          <Field label="Parâmetros de botões"><Input name="button_params" /></Field>
          <div />
          <Field label="Máximo de destinatários"><Input name="max_recipients" type="number" min={1} defaultValue={1000} /></Field>
          <Field label="Custo estimado por mensagem"><Input name="unit_cost" inputMode="decimal" placeholder="você informa" /></Field>
          <Field label="Orçamento máximo"><Input name="max_budget" inputMode="decimal" /></Field>
          <div className="md:col-span-3"><Button disabled={!numbers.length || !templates.length || !segments.length}>Salvar rascunho</Button>
            {(!numbers.length || !templates.length || !segments.length) && <p className="mt-1 text-xs text-foreground-muted">É preciso ter número ativo, template aprovado e segmento.</p>}</div>
        </form>
      </Section>
    </div>
  );
}
