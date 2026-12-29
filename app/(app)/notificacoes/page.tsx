import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { ActionForm } from "@/components/performance/action-form";
import { DeviceSetup, type Device } from "@/components/notifications/device-setup";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { savePreferencesAction, sendClientTestPushAction, updateNotificationAction } from "@/lib/notifications/actions";
import { FILTERS, FILTER_TOPICS, TOPIC_LABEL, type Filter, type Topic } from "@/lib/notifications/engine";
import { toPreferences } from "@/lib/notifications/job";
import { vapidConfig } from "@/lib/notifications/push";
import { loadSettings, type Db } from "@/lib/performance/load";

interface Row { id: string; topic: Topic; severity: string; title: string; body: string; url: string; created_at: string; read_at: string | null; acknowledged_at: string | null; push_deliveries: Array<{ status: string }> }
const small = "rounded-md border border-border px-2 py-1 text-xs";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { profile, organization } = await getTenantContext();
  if (!can(profile.role, "traffic.write")) redirect("/dashboard");
  const { f } = await searchParams;
  const filter: Filter = f && f in FILTERS ? (f as Filter) : "all";
  const db = (await createClient()) as Db;

  let query = db.from("notifications").select("id, topic, severity, title, body, url, created_at, read_at, acknowledged_at, push_deliveries(status)").eq("profile_id", profile.id).order("created_at", { ascending: false }).limit(100);
  if (filter === "archived") query = query.not("archived_at", "is", null);
  else query = query.is("archived_at", null).or(`snoozed_until.is.null,snoozed_until.lt.${new Date().toISOString()}`);
  if (filter === "unread") query = query.is("read_at", null);
  if (FILTER_TOPICS[filter]) query = query.in("topic", FILTER_TOPICS[filter]);

  const [list, pref, devices] = await Promise.all([
    query,
    db.from("notification_preferences").select("*").eq("profile_id", profile.id).maybeSingle(),
    db.from("push_subscriptions").select("id, endpoint, device_label, created_at, last_success_at").eq("profile_id", profile.id).is("revoked_at", null).order("created_at"),
  ]);
  if (list.error) return <p className="text-sm text-foreground-muted">Notificações indisponíveis (verifique se a migration foi aplicada).</p>;
  const rows = list.data as Row[];
  const p = toPreferences(pref.data, profile.role);
  const clients = can(profile.role, "notifications.manage")
    ? ((await db.from("clients").select("id, trade_name").eq("organization_id", organization.id).eq("status", "ACTIVE").is("archived_at", null).order("trade_name")).data ?? []) as Array<{ id: string; trade_name: string }>
    : null;
  const reportTime = (await loadSettings(db, organization.id)).reportTime;
  const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: organization.timezone, dateStyle: "short", timeStyle: "short" });
  const act = (id: string | null, what: string, label: string) => (
    <form action={updateNotificationAction}><input type="hidden" name="id" value={id ?? ""} /><input type="hidden" name="what" value={what} /><button className={small}>{label}</button></form>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Notificações</h1>
        {act(null, "readAll", "Marcar todas como lidas")}
      </div>
      <nav className="flex gap-1 overflow-x-auto text-sm">{(Object.keys(FILTERS) as Filter[]).map((k) => <Link key={k} href={`/notificacoes?f=${k}`} className={`shrink-0 rounded-md px-3 py-1.5 ${k === filter ? "bg-accent/15 font-medium text-foreground" : "text-foreground-secondary"}`}>{FILTERS[k]}</Link>)}</nav>
      {rows.length === 0 ? <Card className="p-4 text-sm text-foreground-muted">Nada por aqui.</Card> : (
        <ul className="space-y-2">
          {rows.map((n) => (
            <li key={n.id}>
              <Card className={`space-y-2 p-3 text-sm ${n.read_at ? "opacity-75" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <Link href={n.url} className="min-w-0 font-medium hover:underline">{!n.read_at && <span aria-label="não lida" className="mr-2 inline-block size-2 rounded-full bg-accent" />}{n.title}</Link>
                  {n.severity === "CRITICAL" && <span className="shrink-0 rounded-md bg-danger-subtle px-2 text-xs text-danger">Crítico</span>}
                </div>
                <p className="break-words text-foreground-secondary">{n.body}</p>
                <p className="text-xs text-foreground-muted">{when(n.created_at)} · {TOPIC_LABEL[n.topic]}{n.acknowledged_at && " · reconhecida"}{n.push_deliveries.some((d) => d.status === "SENT") ? " · push enviado" : n.push_deliveries.some((d) => d.status === "FAILED") ? " · push falhou" : ""}</p>
                {filter !== "archived" && (
                  <div className="flex flex-wrap gap-2">
                    {!n.read_at && act(n.id, "read", "Marcar como lida")}
                    {!n.acknowledged_at && act(n.id, "ack", "Reconhecer")}
                    {act(n.id, "snooze", "Adiar 24 h")}
                    {act(n.id, "archive", "Arquivar")}
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Este aparelho</h2>
        <DeviceSetup publicKey={vapidConfig()?.publicKey ?? null} devices={(devices.data ?? []) as Device[]} />
      </Card>
      {clients && (
        <Card className="p-4">
          <h2 className="text-sm font-semibold">Testar com dados de um cliente</h2>
          <p className="mt-1 text-xs text-foreground-muted">Envia só para os seus aparelhos o relatório de ontem e até 3 acontecimentos atuais, com o mesmo texto do envio real.</p>
          <ActionForm action={sendClientTestPushAction} submit="Enviar teste" className="mt-2 grid gap-3 text-sm">
            <label className="text-xs">Cliente
              <select name="client_id" required className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm">
                {clients.map((c) => <option key={c.id} value={c.id}>{c.trade_name}</option>)}
              </select>
            </label>
          </ActionForm>
        </Card>
      )}
      <Card className="p-4">
        <h2 className="text-sm font-semibold">Minhas preferências de push</h2>
        {p.hideDetails && <p role="alert" className="mt-2 text-sm text-danger">Seus pushes estão chegando sem o nome do cliente e sem valores. Desmarque “Ocultar cliente e valores na tela bloqueada” e salve.</p>}
        <ActionForm action={savePreferencesAction} submit="Salvar preferências" className="mt-2 grid gap-3 text-sm sm:grid-cols-2">
          {([["leads", "Novos leads (formulários, integração e cadastro)", p.leads], ["lead_name", "Mostrar o nome do lead na tela bloqueada", p.leadName], ["bookings", "Reuniões agendadas, reagendadas e canceladas", p.bookings], ["summary", `Relatórios diários: por cliente e resumo geral (a partir das ${reportTime})`, p.summary], ["performance", "Desempenho crítico", p.performance], ["budget", "Verba das contas", p.budget], ["sync", "Falhas de sincronização", p.sync], ["hide_details", "Ocultar cliente e valores na tela bloqueada", p.hideDetails]] as const).map(([name, label, on]) => (
            <label key={name} className="flex items-center gap-2"><input type="checkbox" name={name} defaultChecked={on} />{label}</label>
          ))}
          <span className="hidden sm:block" />
          <label className="text-xs">Silenciar de<input type="time" name="quiet_start" defaultValue={p.quietStart?.slice(0, 5) ?? ""} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm" /></label>
          <label className="text-xs">até<input type="time" name="quiet_end" defaultValue={p.quietEnd?.slice(0, 5) ?? ""} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm" /></label>
          <p className="col-span-full text-xs text-foreground-muted">Verba crítica (menos de 1 dia ou esgotada) é enviada mesmo no silêncio. A central mostra tudo, independentemente das preferências.</p>
        </ActionForm>
      </Card>
    </div>
  );
}
