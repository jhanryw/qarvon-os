import { Card } from "@/components/ui/card";
import { requireWhatsAppAccess } from "@/lib/whatsapp/access";
import { WhatsAppClient } from "@/lib/whatsapp/client";
import { WhatsAppApiError, type WhatsAppErrorInfo } from "@/lib/whatsapp/errors";
import { listMessages } from "@/lib/whatsapp/history";
import { ACCOUNT_MISMATCH, HELLO_WORLD } from "@/lib/whatsapp/templates";
import { readWhatsAppConfig } from "@/lib/whatsapp/config";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { MetaError } from "@/app/(app)/configuracoes/integracoes/whatsapp/meta-error";
import { SendForm } from "@/app/(app)/configuracoes/integracoes/whatsapp/send-form";

async function attempt<T>(load: () => Promise<T>): Promise<{ data: T | null; error: WhatsAppErrorInfo | null }> {
  try {
    return { data: await load(), error: null };
  } catch (error) {
    if (!(error instanceof WhatsAppApiError)) throw error;
    return { data: null, error: error.info };
  }
}

export default async function WhatsAppPage() {
  // O layout explica o caso "organização não habilitada"; aqui só não renderiza nada.
  const { organizationId: current, organization } = await getTenantContext();
  if (readWhatsAppConfig().organizationId !== current) return null;
  const { config, organizationId } = await requireWhatsAppAccess();
  const client = config.connection ? new WhatsAppClient(config.connection) : null;

  const [phone, account, templates, history, owns] = await Promise.all([
    client ? attempt(() => client.getPhoneNumber()) : null,
    client && config.connection?.businessAccountId ? attempt(() => client.getBusinessAccount()) : null,
    client && config.connection?.businessAccountId ? attempt(() => client.listTemplates()) : null,
    listMessages(organizationId),
    client && config.connection?.businessAccountId ? attempt(() => client.accountOwnsPhoneNumber()) : null,
  ]);

  const approved = templates?.data?.filter((t) => t.status === "APPROVED" && t.sendable) ?? [];
  // Sem a lista da conta, ainda dá para testar o hello_world oficial.
  const options = approved.length ? approved : [HELLO_WORLD];
  const connected = Boolean(phone?.data);
  const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: organization.timezone });

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="mb-3 text-base font-semibold text-foreground">Status da conexão</h2>
        <p className={connected ? "text-sm font-medium text-success" : "text-sm font-medium text-danger"}>
          {connected ? "Conectado à Graph API" : config.connection ? "Falha na conexão" : "Não configurado"}
        </p>
        {config.missing.length > 0 && (
          <p className="mt-1 text-sm text-warning">Variáveis ausentes ou inválidas no servidor: {config.missing.join(", ")}.</p>
        )}
        {owns?.data === false && <p role="alert" className="mt-1 text-sm font-medium text-danger">{ACCOUNT_MISMATCH}</p>}
        {config.connection && (
          <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div><dt className="text-foreground-muted">Número de teste</dt><dd className="text-foreground">{phone?.data?.display_phone_number ?? "—"}</dd></div>
            <div><dt className="text-foreground-muted">Nome verificado</dt><dd className="text-foreground">{phone?.data?.verified_name ?? "—"}</dd></div>
            <div><dt className="text-foreground-muted">Phone Number ID</dt><dd className="text-foreground">{config.connection.phoneNumberId}</dd></div>
            <div><dt className="text-foreground-muted">Conta WhatsApp Business</dt><dd className="text-foreground">{account?.data ? `${account.data.name ?? "—"} (${account.data.id})` : (config.connection.businessAccountId ?? "—")}</dd></div>
            <div><dt className="text-foreground-muted">Qualidade</dt><dd className="text-foreground">{phone?.data?.quality_rating ?? "—"}</dd></div>
            <div><dt className="text-foreground-muted">Versão da Graph API</dt><dd className="text-foreground">{config.connection.apiVersion}</dd></div>
          </dl>
        )}
        {phone?.error && <div className="mt-3"><MetaError message={phone.error.message} meta={phone.error} /></div>}
        {account?.error && <div className="mt-3"><MetaError message={account.error.message} meta={account.error} /></div>}
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-semibold text-foreground">Enviar mensagem de teste</h2>
        {templates?.error && <div className="mb-3"><MetaError message={templates.error.message} meta={templates.error} /></div>}
        {!approved.length && <p className="mb-3 text-xs text-foreground-muted">Lista de templates da conta indisponível: exibindo o hello_world oficial (prévia de referência).</p>}
        <SendForm templates={options} defaultRecipient={config.testRecipients[0] ?? ""} disabled={!config.connection} />
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-semibold text-foreground">Histórico de envios de teste</h2>
        {history === null ? (
          <p className="text-sm text-warning">Histórico indisponível. Confira se a migration 20270120100000 foi aplicada.</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-foreground-muted">Nenhum envio ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-foreground-muted">
                <tr><th className="py-2 pr-4">Data</th><th className="py-2 pr-4">Destinatário</th><th className="py-2 pr-4">Template</th><th className="py-2 pr-4">Resultado</th><th className="py-2">ID da Meta / erro</th></tr>
              </thead>
              <tbody>
                {history.map((m) => (
                  <tr key={m.id} className="border-t border-border-subtle align-top">
                    <td className="whitespace-nowrap py-2 pr-4">{dateTime.format(new Date(m.created_at))}</td>
                    <td className="py-2 pr-4">{m.recipient}</td>
                    <td className="py-2 pr-4">{m.template_name} ({m.template_language})</td>
                    <td className={m.status === "ACCEPTED" ? "py-2 pr-4 text-success" : "py-2 pr-4 text-danger"}>{m.status === "ACCEPTED" ? "Aceita" : "Falhou"}</td>
                    <td className="break-all py-2 text-xs">{m.meta_message_id ?? `${m.error_code ? `(${m.error_code}) ` : ""}${m.error_message ?? "—"}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
