import Link from "next/link";
import { Card } from "@/components/ui/card";
import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { readWhatsAppConfig } from "@/lib/whatsapp/config";

export default async function WhatsAppLayout({ children }: { children: React.ReactNode }) {
  const { organizationId } = await requirePageAccess("whatsapp.manage");
  const owner = readWhatsAppConfig().organizationId;

  return (
    <div>
      <SettingsSubnav active="whatsapp" />
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-foreground">WhatsApp Cloud API</h1>
        <p className="text-sm text-foreground-secondary">Integração oficial com a Meta — ambiente de teste.</p>
      </div>
      {owner === organizationId ? (
        <>
          <nav className="mb-6 flex gap-4 text-sm font-medium">
            <Link href="/configuracoes/integracoes/whatsapp" className="text-accent-strong hover:underline">Conexão e envio</Link>
            <Link href="/configuracoes/integracoes/whatsapp/templates" className="text-accent-strong hover:underline">Templates</Link>
          </nav>
          {children}
        </>
      ) : (
        <Card>
          <p className="text-sm text-warning">
            {owner
              ? "O WhatsApp não está habilitado para esta organização."
              : "Para habilitar, defina no servidor a variável WHATSAPP_ORGANIZATION_ID com o ID desta organização:"}
          </p>
          {!owner && <code className="mt-2 block text-xs">{organizationId}</code>}
        </Card>
      )}
    </div>
  );
}
