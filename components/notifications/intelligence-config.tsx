// Configuração do motor (agência ou um cliente) e as ocorrências registradas. Componente de servidor.
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ActionForm } from "@/components/performance/action-form";
import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { CATALOG, FAMILY_LABEL, TYPE_KEYS, isTypeKey, type Family } from "@/lib/intelligence/catalog";
import { DEFAULT_LIMITS, INDICATORS, INDICATOR_LABEL, KINDS, LIMIT_KEYS, LIMIT_LABEL, MODES, MODE_LABEL, effectiveMode, indicatorsOf, parseSettings, shareIndicatorsOf } from "@/lib/intelligence/config";
import { KIND_LABEL, UNIT } from "@/lib/intelligence/detectors";
import { CopyButton } from "@/components/notifications/copy-button";
import { saveClientNotificationSettingsAction, saveOrgNotificationSettingsAction } from "@/lib/intelligence/actions";
import type { Db } from "@/lib/performance/load";

interface Row { id: string; client_id: string; type: string; body: string; simulated: boolean; first_detected_at: string; resolved_at: string | null; notified_at: string | null; clients: { trade_name: string } | null }

export async function IntelligenceConfig({ clientId }: { clientId?: string }) {
  const { organization, organizationId } = await getTenantContext();
  const db = (await createClient()) as Db;

  let history = db.from("notification_occurrences").select("id, client_id, type, body, simulated, first_detected_at, resolved_at, notified_at, clients(trade_name)")
    .eq("organization_id", organizationId).order("first_detected_at", { ascending: false }).limit(50);
  if (clientId) history = history.eq("client_id", clientId);

  const reportsQuery = clientId
    ? db.from("client_daily_reports").select("id, report_date, simulated, complete, internal_text, full_text").eq("organization_id", organizationId).eq("client_id", clientId).order("report_date", { ascending: false }).limit(7)
    : null;
  const [org, own, list, reports] = await Promise.all([
    db.from("notification_settings").select("config").eq("organization_id", organizationId).maybeSingle(),
    clientId ? db.from("client_notification_settings").select("config").eq("organization_id", organizationId).eq("client_id", clientId).maybeSingle() : { data: null, error: null },
    history,
    reportsQuery ?? { data: null, error: null },
  ]);
  if (org.error || own.error || list.error || reports.error) return <p className="text-sm text-foreground-muted">Motor de avisos indisponível (verifique se a migration foi aplicada).</p>;

  const orgConfig = parseSettings(org.data?.config);
  const clientConfig = clientId ? parseSettings(own.data?.config) : undefined;
  const rows = list.data as unknown as Row[];
  const reportRows = (reports.data ?? []) as Array<{ id: string; report_date: string; simulated: boolean; complete: boolean; internal_text: string; full_text: string }>;
  const mine = clientConfig ?? orgConfig;
  const groups = [
    { name: "indicators", own: "own_indicators", title: "Relatório interno (push e tela, só para a agência)", shown: indicatorsOf(orgConfig, clientConfig), custom: clientConfig?.indicators !== undefined },
    { name: "share_indicators", own: "own_share_indicators", title: "Relatório para compartilhar no WhatsApp", shown: shareIndicatorsOf(orgConfig, clientConfig), custom: clientConfig?.shareIndicators !== undefined },
  ];
  const field = "w-24 rounded-md border border-border bg-surface px-2 py-1 text-sm";
  const legend = "mb-1 text-xs uppercase tracking-wide text-foreground-muted";
  const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: organization.timezone, dateStyle: "short", timeStyle: "short" });
  const families = Object.keys(FAMILY_LABEL) as Family[];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h2 className="text-sm font-semibold">{clientId ? "Avisos deste cliente" : "Avisos da agência (padrão de todos os clientes)"}</h2>
        <p className="mt-1 text-xs text-foreground-muted">Simulação registra o que seria enviado, sem push. Ativo envia push aos administradores: ao abrir, uma vez por dia enquanto continuar e ao resolver.</p>
        <ActionForm action={clientId ? saveClientNotificationSettingsAction : saveOrgNotificationSettingsAction} submit="Salvar" className="mt-3 space-y-3 text-sm">
          {clientId && (
            <>
              <input type="hidden" name="client_id" value={clientId} />
              <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={clientConfig?.enabled !== false} />Motor de avisos ligado para este cliente</label>
            </>
          )}
          {!clientId && (
            <label className="flex items-start gap-2"><input type="checkbox" name="org_summary" defaultChecked={orgConfig.orgSummary !== false} />Enviar também o resumo diário geral da agência (desmarque para receber só relatórios por cliente e avisos por acontecimento)</label>
          )}
          {families.map((family) => (
            <fieldset key={family} className="space-y-1">
              <legend className="mb-1 text-xs uppercase tracking-wide text-foreground-muted">{FAMILY_LABEL[family]}</legend>
              {TYPE_KEYS.filter((k) => CATALOG[k].family === family).map((k) => (
                <label key={k} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{CATALOG[k].label}</span>
                  <select name={k} defaultValue={(clientConfig ?? orgConfig).types?.[k] ?? ""} className="rounded-md border border-border bg-surface px-2 py-1 text-sm">
                    <option value="">{clientId ? `Herdar (${MODE_LABEL[effectiveMode(orgConfig, undefined, k)]})` : MODE_LABEL.OFF}</option>
                    {MODES.filter((m) => clientId || m !== "OFF").map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
                  </select>
                </label>
              ))}
            </fieldset>
          ))}
          <fieldset className="space-y-1">
            <legend className={legend}>Objetivos acompanhados {clientId ? "(nenhum marcado = herdar)" : "(nenhum marcado = todos)"}</legend>
            <div className="flex flex-wrap gap-3">
              {KINDS.map((k) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="objectives" value={k} defaultChecked={mine.objectives?.includes(k)} />{KIND_LABEL[k]}</label>)}
            </div>
          </fieldset>
          {groups.map((g) => (
            <fieldset key={g.name} className="space-y-1">
              <legend className={legend}>{g.title}</legend>
              {clientId && <label className="flex items-center gap-2"><input type="checkbox" name={g.own} defaultChecked={g.custom} />Personalizar para este cliente (desmarcado = padrão da agência)</label>}
              <div className="grid gap-1 sm:grid-cols-2">
                {INDICATORS.map((i) => <label key={i} className="flex items-center gap-2"><input type="checkbox" name={g.name} value={i} defaultChecked={g.shown.includes(i)} />{INDICATOR_LABEL[i]}</label>)}
              </div>
            </fieldset>
          ))}
          <fieldset className="space-y-1">
            <legend className={legend}>Variação mínima para avisar (%) — vazio = {clientId ? "herdar" : "padrão"}</legend>
            {LIMIT_KEYS.map((k) => (
              <label key={k} className="flex items-center justify-between gap-2">
                <span>{LIMIT_LABEL[k]}</span>
                <input name={`limit_${k}`} inputMode="decimal" defaultValue={mine.limits?.[k] ?? ""} placeholder={String((clientId ? orgConfig.limits?.[k] : undefined) ?? DEFAULT_LIMITS[k])} className={field} />
              </label>
            ))}
          </fieldset>
          <fieldset className="space-y-1">
            <legend className={legend}>Custo máximo por resultado — vazio = {clientId ? "herdar" : "sem limite"}</legend>
            {KINDS.map((k) => (
              <label key={k} className="flex items-center justify-between gap-2">
                <span>Custo por {UNIT[k]}</span>
                <input name={`max_${k}`} inputMode="decimal" defaultValue={mine.maxCost?.[k] ?? ""} placeholder={clientId ? String(orgConfig.maxCost?.[k] ?? "") : ""} className={field} />
              </label>
            ))}
          </fieldset>
        </ActionForm>
      </Card>

      {!clientId && (
        <p className="text-sm"><Link href="/configuracoes/notificacoes/simulacao" className="underline">Simular avisos sobre os últimos dias</Link> — não envia nem grava nada.</p>
      )}

      {clientId && (
        <Card className="p-4">
          <h2 className="text-sm font-semibold">Relatórios diários</h2>
          {reportRows.length === 0 ? <p className="mt-2 text-sm text-foreground-muted">Nenhum relatório gerado. Ligue &quot;Relatório diário&quot; em Simulação ou Ativo.</p> : reportRows.map((r, i) => (
            <details key={r.id} open={i === 0} className="mt-2 text-sm">
              <summary className="cursor-pointer">{r.report_date.split("-").reverse().join("/")}{r.simulated ? " · simulação (sem push)" : ""}</summary>
              <p className="mt-2 text-xs uppercase tracking-wide text-foreground-muted">Interno</p>
              <pre className="whitespace-pre-wrap break-words font-sans text-foreground-secondary">{r.internal_text}</pre>
              <p className="mt-3 text-xs uppercase tracking-wide text-foreground-muted">Para compartilhar</p>
              <pre className="whitespace-pre-wrap break-words font-sans text-foreground-secondary">{r.full_text}</pre>
              {r.complete ? <CopyButton text={r.full_text} label="Copiar para o WhatsApp" /> : <p className="mt-2 text-xs text-foreground-muted">Números incompletos: não compartilhar.</p>}
            </details>
          ))}
        </Card>
      )}

      <Card className="p-4">
        <h2 className="text-sm font-semibold">Ocorrências recentes</h2>
        {rows.length === 0 ? <p className="mt-2 text-sm text-foreground-muted">Nada registrado.</p> : (
          <ul className="mt-2 divide-y divide-border-subtle text-sm">
            {rows.map((r) => (
              <li key={r.id} className="py-2">
                <p className="font-medium">
                  {!clientId && <Link href={`/clientes/${r.client_id}?aba=notificacoes`} className="hover:underline">{r.clients?.trade_name ?? "Cliente"} · </Link>}
                  {isTypeKey(r.type) ? CATALOG[r.type].label : r.type}
                </p>
                <p className="break-words text-foreground-secondary">{r.body}</p>
                <p className="text-xs text-foreground-muted">
                  {when(r.first_detected_at)} · {r.resolved_at ? `resolvida em ${when(r.resolved_at)}` : "aberta"} · {r.simulated ? "simulação (sem push)" : r.notified_at ? "avisada" : "sem push"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
