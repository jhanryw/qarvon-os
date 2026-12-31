import { must } from "@/lib/connect/db";
import { connectEnv } from "@/lib/connect/env";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveSettingsAction } from "../../actions";
import { loadCompany } from "../../server";
import { Field, Flash, Hidden, Section, Table, when, type Search } from "../../ui";

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export default async function Settings({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps } = await loadCompany((await params).companyId);
  const audit = await must(deps.db.from("connect_audit_log").select("*").eq("company_id", company.id).order("id", { ascending: false }).limit(50), "audit");
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title="Envios e limites" hint={connectEnv().sendingEnabled ? "O servidor permite envios; as regras abaixo ainda valem." : "O servidor está com envios desligados."}>
        <form action={saveSettingsAction} className="grid gap-3 md:grid-cols-3">
          <Hidden company={company.id} back={`/connect/${company.id}/ajustes`} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sending_enabled" defaultChecked={company.sending_enabled} /> Envios ativados</label>
          <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="test_mode" defaultChecked={company.test_mode} /> Modo de teste (só envia para a lista abaixo)</label>
          <Field label="Destinatários de teste (com DDI, um por linha)" className="md:col-span-3"><Textarea name="test_recipients" rows={3} defaultValue={company.test_recipients.join("\n")} /></Field>
          <Field label="Fuso horário"><Input name="timezone" defaultValue={company.timezone} /></Field>
          <Field label="Início da janela"><Input type="time" name="send_window_start" defaultValue={company.send_window_start.slice(0, 5)} /></Field>
          <Field label="Fim da janela"><Input type="time" name="send_window_end" defaultValue={company.send_window_end.slice(0, 5)} /></Field>
          <fieldset className="flex flex-wrap gap-3 text-sm md:col-span-3"><legend className="mb-1 text-xs text-foreground-secondary">Dias permitidos</legend>
            {DAYS.map((d, i) => <label key={d} className="flex items-center gap-1"><input type="checkbox" name="send_days" value={i} defaultChecked={company.send_days.includes(i)} />{d}</label>)}
          </fieldset>
          <Field label="Máx. marketing por contato"><Input type="number" name="marketing_cap_count" min={0} defaultValue={company.marketing_cap_count} /></Field>
          <Field label="…a cada quantos dias"><Input type="number" name="marketing_cap_days" min={1} defaultValue={company.marketing_cap_days} /></Field>
          <div />
          <Field label="Guardar mensagens (dias; vazio = sem prazo)"><Input type="number" name="message_retention_days" min={30} defaultValue={company.message_retention_days ?? ""} /></Field>
          <Field label="Guardar eventos brutos da Meta (dias)"><Input type="number" name="event_retention_days" min={1} defaultValue={company.event_retention_days} /></Field>
          <div className="md:col-span-3"><Button>Salvar</Button></div>
        </form>
      </Section>
      <Section title="Auditoria" hint="Últimas 50 operações administrativas.">
        <Table head={["Quando", "Ação", "Detalhe"]} rows={audit.map((a) => [when(a.created_at, company.timezone), a.action, a.target ?? ""])} />
      </Section>
    </div>
  );
}
