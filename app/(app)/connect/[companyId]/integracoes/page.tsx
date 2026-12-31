import { SCOPES } from "@/lib/connect/api";
import { must } from "@/lib/connect/db";
import { OUTBOUND_EVENTS } from "@/lib/connect/outbound";
import { tokensThisMonth } from "@/lib/connect/ai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { revokeAction, saveAiAction, sgaSyncAction } from "../../actions";
import { EndpointForm, KeyForm } from "../../secret-forms";
import { loadCompany } from "../../server";
import { Badge, Field, Flash, Hidden, Section, Table, when, type Search } from "../../ui";

export default async function Integrations({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps } = await loadCompany((await params).companyId);
  const [keys, endpoints, deliveries, ai, aiKey, integrations, syncs, used] = await Promise.all([
    must(deps.db.from("connect_api_keys").select("id,name,prefix,scopes,created_at,last_used_at,revoked_at").eq("company_id", company.id).order("created_at"), "keys"),
    must(deps.db.from("connect_outbound_endpoints").select("id,url,events,active").eq("company_id", company.id), "endpoints"),
    must(deps.db.from("connect_outbound_deliveries").select("*").eq("company_id", company.id).order("created_at", { ascending: false }).limit(10), "deliveries"),
    deps.db.from("connect_ai_settings").select("*").eq("company_id", company.id).maybeSingle(),
    deps.db.from("connect_ai_secrets").select("company_id").eq("company_id", company.id).maybeSingle(),
    must(deps.db.from("connect_integrations").select("*").eq("company_id", company.id), "integrations"),
    must(deps.db.from("connect_sync_runs").select("*").eq("company_id", company.id).order("created_at", { ascending: false }).limit(10), "syncs"),
    tokensThisMonth(deps, company.id),
  ]);
  const base = `/connect/${company.id}/integracoes`;
  const s = ai.data;
  const revoke = (id: string, kind: "key" | "endpoint") => <form action={revokeAction}><Hidden company={company.id} back={base} id={id} kind={kind} /><button className="text-xs text-danger underline">{kind === "key" ? "Revogar" : "Remover"}</button></form>;
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title="API externa" hint="Base: /api/connect/v1. Cada chave vale só para esta empresa. Referência em docs/connect/API.md.">
        <Table head={["Nome", "Início", "Escopos", "Último uso", ""]} empty="Nenhuma chave."
          rows={keys.map((k) => [k.name, <code key="p">{k.prefix}…</code>, <span key="s" className="text-xs">{k.scopes.join(", ")}</span>, when(k.last_used_at, company.timezone), k.revoked_at ? "Revogada" : revoke(k.id, "key")])} />
        <div className="mt-3"><KeyForm companyId={company.id} scopes={SCOPES} /></div>
      </Section>
      <Section title="Webhooks de saída" hint="Para n8n, ERP ou outro sistema. Cada entrega é assinada com HMAC.">
        <Table head={["URL", "Eventos", ""]} empty="Nenhum destino." rows={endpoints.map((e) => [e.url, <span key="v" className="text-xs">{e.events.join(", ")}</span>, revoke(e.id, "endpoint")])} />
        <div className="mt-3"><EndpointForm companyId={company.id} events={OUTBOUND_EVENTS} /></div>
        {deliveries.length > 0 && <div className="mt-3"><Table head={["Quando", "Evento", "Situação", "HTTP"]} rows={deliveries.map((d) => [when(d.created_at, company.timezone), d.event, <Badge key="s" value={d.status} />, d.response_status ?? "—"])} /></div>}
      </Section>
      <Section title="Inteligência artificial (opcional)" hint={`Desligada por padrão. Uso no mês: ${used} tokens. ${aiKey.data ? "Chave salva." : "Sem chave."}`}>
        <form action={saveAiAction} className="grid gap-3 md:grid-cols-3" key={s ? "salvo" : "novo"}>
          <Hidden company={company.id} back={base} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={s?.enabled} /> IA ligada</label>
          <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="auto_reply" defaultChecked={s?.auto_reply} /> Responder automaticamente (senão só classifica e detecta descadastro)</label>
          <Field label="Provedor"><Select name="provider" defaultValue={s?.provider ?? "anthropic"}><option value="anthropic">Anthropic</option><option value="openai_compatible">Compatível com OpenAI</option></Select></Field>
          <Field label="Modelo"><Input name="model" defaultValue={s?.model ?? ""} placeholder="ex.: claude-sonnet-5-6" /></Field>
          <Field label="URL base (só compatível)"><Input name="base_url" type="url" defaultValue={s?.base_url ?? ""} /></Field>
          <Field label="Chave da API (deixe vazio para manter)"><Input name="api_key" type="password" autoComplete="off" /></Field>
          <Field label="Limite mensal de tokens"><Input name="monthly_token_limit" type="number" min={0} defaultValue={s?.monthly_token_limit ?? 200000} /></Field>
          <Field label="Pausa após atendimento humano (min)"><Input name="handoff_minutes" type="number" min={5} defaultValue={s?.handoff_minutes ?? 720} /></Field>
          <Field label="Instruções da empresa" className="md:col-span-3"><Textarea name="prompt" rows={3} defaultValue={s?.prompt ?? ""} /></Field>
          <Field label="Base de conhecimento (única fonte de respostas)" className="md:col-span-3"><Textarea name="knowledge" rows={6} defaultValue={s?.knowledge ?? ""} /></Field>
          <div className="md:col-span-3"><Button>Salvar</Button></div>
        </form>
      </Section>
      <Section title="SGA e ERP" hint="O SGA segue como fonte da verdade. O conector real depende da documentação e credenciais da API; o ERP (Santtorini) usa a API externa acima."
        actions={<form action={sgaSyncAction}><Hidden company={company.id} back={base} /><Button variant="secondary">Testar sincronização SGA</Button></form>}>
        <Table head={["Sistema", "Situação", "Última execução", "Erro"]} empty="Conector SGA pendente de homologação." rows={integrations.map((i) => [i.kind, <Badge key="s" value={i.status} />, when(i.last_run_at, company.timezone), i.last_error ?? ""])} />
        {syncs.length > 0 && <Table head={["Quando", "Resultado", "Recebidos", "Erro"]} rows={syncs.map((r) => [when(r.created_at, company.timezone), <Badge key="s" value={r.status} />, r.received, r.error ?? ""])} />}
      </Section>
    </div>
  );
}
