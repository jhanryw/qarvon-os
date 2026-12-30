import { Card } from "@/components/ui/card";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { requireWhatsAppAccess } from "@/lib/whatsapp/access";
import { WhatsAppClient } from "@/lib/whatsapp/client";
import { readWhatsAppConfig } from "@/lib/whatsapp/config";
import { WhatsAppApiError, type WhatsAppErrorInfo } from "@/lib/whatsapp/errors";
import { ACCOUNT_MISMATCH, type MessageTemplate } from "@/lib/whatsapp/templates";
import { MetaError } from "@/app/(app)/configuracoes/integracoes/whatsapp/meta-error";
import { RefreshButton } from "@/app/(app)/configuracoes/integracoes/whatsapp/templates/refresh-button";
import { TemplateForm } from "@/app/(app)/configuracoes/integracoes/whatsapp/templates/template-form";

const STATUS_CLASS: Record<string, string> = { APPROVED: "text-success", REJECTED: "text-danger", PENDING: "text-warning" };

export default async function WhatsAppTemplatesPage() {
  const { organizationId } = await getTenantContext();
  if (readWhatsAppConfig().organizationId !== organizationId) return null;
  const { config } = await requireWhatsAppAccess();
  const ready = Boolean(config.connection?.businessAccountId);

  let templates: MessageTemplate[] = [];
  let failure: WhatsAppErrorInfo | null = null;
  let mismatch = false;
  if (ready) {
    try {
      const client = new WhatsAppClient(config.connection!);
      mismatch = !(await client.accountOwnsPhoneNumber());
      templates = await client.listTemplates();
    } catch (error) {
      if (!(error instanceof WhatsAppApiError)) throw error;
      failure = error.info;
    }
  }

  return (
    <div className="space-y-6">
      {!ready && (
        <Card>
          <p className="text-sm text-warning">
            Configure WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID e WHATSAPP_BUSINESS_ACCOUNT_ID no servidor para gerenciar templates.
          </p>
        </Card>
      )}
      {mismatch && <p role="alert" className="text-sm font-medium text-danger">{ACCOUNT_MISMATCH}</p>}
      <Card>
        <h2 className="mb-3 text-base font-semibold text-foreground">Criar template</h2>
        <TemplateForm disabled={!ready || mismatch} />
      </Card>
      <Card>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-foreground">Templates da conta</h2>
          <RefreshButton />
        </div>
        {failure ? (
          <MetaError message={failure.message} meta={failure} />
        ) : templates.length === 0 ? (
          <p className="text-sm text-foreground-muted">{ready ? "Nenhum template na conta." : "Lista indisponível."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-foreground-muted">
                <tr><th className="py-2 pr-4">Nome</th><th className="py-2 pr-4">Idioma</th><th className="py-2 pr-4">Categoria</th><th className="py-2 pr-4">Status</th><th className="py-2">Corpo</th></tr>
              </thead>
              <tbody>
                {templates.map((t) => (
                  <tr key={t.id} className="border-t border-border-subtle align-top">
                    <td className="break-all py-2 pr-4 font-medium">{t.name}</td>
                    <td className="py-2 pr-4">{t.language}</td>
                    <td className="py-2 pr-4">{t.category}</td>
                    <td className={`py-2 pr-4 ${STATUS_CLASS[t.status] ?? ""}`}>
                      {t.status}
                      {t.rejectedReason && <span className="block text-xs">{t.rejectedReason}</span>}
                    </td>
                    <td className="whitespace-pre-wrap py-2">{t.body}</td>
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
