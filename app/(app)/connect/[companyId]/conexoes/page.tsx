import { must } from "@/lib/connect/db";
import { connectEnv } from "@/lib/connect/env";
import { syncDeadline } from "@/lib/connect/onboarding";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { connectionAction, numberAction, retryWebhooksAction, testSendAction } from "../../actions";
import { loadCompany } from "../../server";
import { SignupButton } from "../../signup-button";
import { Badge, Field, Flash, Hidden, Section, Table, when, type Search } from "../../ui";

const SYNC: Record<string, string> = { REQUESTED: "solicitada", RECEIVING: "recebendo", DONE: "concluída", DECLINED: "histórico não compartilhado pelo cliente", FAILED: "falhou", EXPIRED: "prazo expirado", SKIPPED: "pulada" };

export default async function Connections({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps } = await loadCompany((await params).companyId);
  const env = connectEnv();
  const [connections, numbers, templates, failed, sessions] = await Promise.all([
    must(deps.db.from("connect_connections").select("*").eq("company_id", company.id).order("created_at"), "connections"),
    must(deps.db.from("connect_numbers").select("*").eq("company_id", company.id), "numbers"),
    must(deps.db.from("connect_templates").select("id,name,language,connection_id").eq("company_id", company.id).eq("status", "APPROVED").is("archived_at", null), "templates"),
    must(deps.db.from("connect_webhook_events").select("id,field,status,attempts,error,received_at").eq("company_id", company.id).in("status", ["FAILED", "DEAD"]).order("received_at", { ascending: false }).limit(20), "failed"),
    must(deps.db.from("connect_onboarding_sessions").select("*").eq("company_id", company.id).order("created_at", { ascending: false }).limit(5), "sessions"),
  ]);
  const base = { company: company.id, back: `/connect/${company.id}/conexoes` };
  const op = (action: (f: FormData) => Promise<void>, id: string, value: string, label: string, variant: "secondary" | "danger" = "secondary") => (
    <form action={action}><Hidden {...base} id={id} op={value} /><Button variant={variant} className="px-3 py-1.5 text-xs">{label}</Button></form>
  );
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title="Conectar WhatsApp" hint="Inclui Coexistence: quem já usa o app WhatsApp Business continua usando. O cliente cadastra o próprio meio de pagamento no WhatsApp Manager.">
        {env.missing.length > 0 ? <p className="text-sm text-warning">Faltam variáveis no servidor: {env.missing.join(", ")}.</p>
          : <SignupButton companyId={company.id} appId={env.appId} configId={env.configId} version={env.graphVersion} label={connections.length ? "Conectar ou reconectar" : "Conectar WhatsApp"} />}
      </Section>
      {connections.map((c) => (
        <Section key={c.id} title={c.name ?? `Conta ${c.waba_id}`} hint={`WABA ${c.waba_id} · verificada em ${when(c.last_checked_at, company.timezone)}`} actions={<Badge value={c.status} />}>
          {c.last_error && <p className="mb-2 text-sm text-danger">{c.last_error}</p>}
          <p className="mb-3 text-xs text-foreground-muted">Webhooks: {c.webhooks_subscribed ? "inscritos" : "não inscritos"} · Marketing Messages API: {c.marketing_status ?? "não verificada"}</p>
          {c.status !== "DISCONNECTED" && (
            <div className="mb-3 flex flex-wrap items-end gap-2">
              {op(connectionAction, c.id, "diagnose", "Diagnosticar")}
              {op(connectionAction, c.id, "resubscribe", "Reinscrever webhooks")}
              {op(connectionAction, c.id, "templates", "Sincronizar templates")}
              <form action={connectionAction} className="flex items-end gap-2"><Hidden {...base} id={c.id} op="disconnect" /><Input name="confirm" placeholder="Digite DESCONECTAR" aria-label="Confirmação de desconexão" className="w-48" /><Button variant="danger" className="px-3 py-1.5 text-xs">Desconectar</Button></form>
            </div>
          )}
          <div className="space-y-3">
            {numbers.filter((n) => n.connection_id === c.id).map((n) => {
              const deadline = syncDeadline(n);
              const open = deadline && deadline.getTime() > Date.now();
              return (
                <div key={n.id} className="rounded-md border border-border-subtle p-3">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{n.display_phone_number ?? n.phone_number_id} <span className="font-normal text-foreground-muted">{n.verified_name}</span> <Badge value={n.status} />{n.is_on_biz_app && <Badge value="Coexistence" />}</p>
                  <p className="text-xs text-foreground-muted">Qualidade: {n.quality_rating ?? "—"} · Limite: {n.messaging_limit ?? "—"}</p>
                  {n.is_on_biz_app && (
                    <div className="mt-2 space-y-1 text-xs text-foreground-secondary">
                      <p>Contatos: {n.sync_contacts_status ? SYNC[n.sync_contacts_status] : "não solicitada"} · Histórico: {n.sync_history_status ? SYNC[n.sync_history_status] : "não solicitado"}{n.sync_history_progress != null && ` (${n.sync_history_progress}%)`}{n.sync_error && ` — ${n.sync_error}`}</p>
                      {open && <p className="text-warning">Prazo para solicitar: {when(deadline.toISOString(), company.timezone)}. Cada sincronização só pode ser pedida uma vez.</p>}
                      <div className="flex flex-wrap gap-2">
                        {open && !n.sync_contacts_status && op(numberAction, n.id, "contacts", "Sincronizar contatos")}
                        {open && !n.sync_history_status && <>{op(numberAction, n.id, "history", "Importar histórico")}{op(numberAction, n.id, "skip-history", "Não importar histórico")}</>}
                      </div>
                    </div>
                  )}
                  {!n.is_on_biz_app && n.status === "PENDING_REGISTRATION" && (
                    <form action={numberAction} className="mt-2 flex items-end gap-2"><Hidden {...base} id={n.id} op="register" /><Field label="PIN de 6 dígitos (verificação em duas etapas)"><Input name="pin" inputMode="numeric" pattern="\d{6}" maxLength={6} required /></Field><Button className="px-3 py-1.5 text-xs">Registrar número</Button></form>
                  )}
                  {n.status === "ACTIVE" && (
                    <details className="mt-2"><summary className="cursor-pointer text-xs text-accent-strong">Enviar mensagem de teste</summary>
                      <form action={testSendAction} className="mt-2 grid gap-2 md:grid-cols-4"><Hidden {...base} number_id={n.id} />
                        <Field label="Destino autorizado"><Input name="phone" required placeholder="+55…" /></Field>
                        <Field label="Template aprovado"><Select name="template_id" required>{templates.filter((t) => t.connection_id === c.id).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language})</option>)}</Select></Field>
                        <Field label="Variáveis, separadas por ;"><Input name="variables" /></Field>
                        <div className="self-end"><Button>Enviar teste</Button></div>
                      </form>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      ))}
      <Section title="Falhas no processamento de eventos" actions={failed.length ? <form action={retryWebhooksAction}><Hidden {...base} /><Button variant="secondary">Reprocessar</Button></form> : undefined}>
        <Table head={["Recebido", "Campo", "Tentativas", "Erro"]} empty="Nenhuma falha." rows={failed.map((f) => [when(f.received_at, company.timezone), f.field, f.attempts, f.error ?? f.status])} />
      </Section>
      <Section title="Tentativas de cadastro">
        <Table head={["Quando", "Resultado", "Etapa", "Erro"]} rows={sessions.map((s) => [when(s.created_at, company.timezone), s.status, s.current_step ?? "", s.error ?? ""])} />
      </Section>
    </div>
  );
}
