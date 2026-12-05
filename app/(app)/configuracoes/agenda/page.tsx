import { Card } from "@/components/ui/card";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { listGoogleCalendarConnections, getCommercialAvailabilityRules } from "@/lib/scheduling/queries";
import { listOrganizationProfiles } from "@/lib/profiles/queries";
import { GoogleConnectionCard } from "@/app/(app)/configuracoes/agenda/google-connection-card";
import { AvailabilityRulesForm } from "@/app/(app)/configuracoes/agenda/availability-rules-form";
import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";

export default async function AgendaSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const { profile } = await getTenantContext();
  const [connections, rules, profiles] = await Promise.all([
    listGoogleCalendarConnections(),
    getCommercialAvailabilityRules(),
    listOrganizationProfiles({ includeInactive: true }),
  ]);

  const myConnection = connections.find((c) => c.profile_id === profile.id) ?? null;

  return (
    <div>
      <SettingsSubnav active="agenda" />
      <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Agenda — Configurações</h1>
        <p className="text-sm text-neutral-500">Conexão com o Google Calendar e disponibilidade comercial.</p>
      </div>

      {params.google_error && (
        <Card className="border-red-200 bg-red-50">
          <p className="text-sm text-red-700">Falha ao conectar o Google Calendar ({params.google_error}). Tente novamente.</p>
        </Card>
      )}
      {params.google_connected && (
        <Card className="border-green-200 bg-green-50">
          <p className="text-sm text-green-700">Google Calendar conectado com sucesso.</p>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-neutral-900">Minha conexão com o Google Calendar</h2>
        <GoogleConnectionCard connection={myConnection} />
      </Card>

      <Card>
        <h2 className="mb-1 text-sm font-semibold text-neutral-900">Equipe conectada</h2>
        <p className="mb-3 text-xs text-neutral-500">Quem já conectou o Google Calendar nesta organização.</p>
        <ul className="space-y-1 text-sm">
          {profiles.map((p) => {
            const connection = connections.find((c) => c.profile_id === p.id);
            const connected = connection && !connection.revoked_at;
            return (
              <li key={p.id} className="flex items-center justify-between">
                <span className="text-neutral-700">{p.name}</span>
                <span className={connected ? "text-green-700" : "text-neutral-400"}>
                  {connected ? `Conectado${connection?.last_auth_error_at ? " (autorização com erro)" : ""}` : "Não conectado"}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      {profile.role === "ADMIN" ? (
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-neutral-900">Disponibilidade comercial (agenda pública)</h2>
          <AvailabilityRulesForm profiles={profiles} rules={rules} />
        </Card>
      ) : (
        <Card>
          <p className="text-sm text-neutral-500">Só administradores podem configurar a disponibilidade comercial.</p>
        </Card>
      )}
      </div>
    </div>
  );
}
