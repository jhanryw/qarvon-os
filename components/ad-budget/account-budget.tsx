import { Card } from "@/components/ui/card";
import { ActionForm } from "@/components/performance/action-form";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
import { addBudgetEntryAction, saveBudgetSettingsAction } from "@/lib/ad-budget/actions";
import { BAND_LABEL, MODE_LABEL, SOURCE_LABEL, money } from "@/lib/ad-budget/engine";
import { loadPositions } from "@/lib/ad-budget/load";
import type { Db } from "@/lib/performance/load";

const field = "mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm";
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const KIND = { BALANCE: "Saldo informado", RECHARGE: "Recarga", ADJUSTMENT: "Ajuste" };
const when = (iso: string | null, timeZone: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone, dateStyle: "short", timeStyle: "short" }) : "—");
const br = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

export async function AccountBudget({ clientId }: { clientId: string }) {
  const { organizationId, organization } = await getTenantContext();
  const db = (await createClient()) as Db;
  let positions, agreed: Array<{ starts_at: string; ends_at: string; planned_amount: string; extra_adjustments: string }> = [], events: Array<{ id: string; ad_account_id: string; message: string; occurred_at: string }> = [];
  try {
    positions = await loadPositions(db, organizationId, new Date(), { clientId });
    agreed = (await db.from("budget_periods").select("starts_at, ends_at, planned_amount, extra_adjustments").eq("organization_id", organizationId).eq("client_id", clientId).eq("status", "ACTIVE")).data ?? [];
    events = (await db.from("ad_budget_events").select("id, ad_account_id, message, occurred_at").eq("organization_id", organizationId).in("ad_account_id", positions.map((p) => p.accountId)).order("occurred_at", { ascending: false }).limit(30)).data ?? [];
  } catch (error) {
    console.error("verba: falha ao carregar", error);
    return <p className="text-sm text-foreground-muted">Verba da conta indisponível: erro de consulta ({(error as { code?: string })?.code ?? "sem código"}). Se for PGRST205/42501, rode supabase/maintenance/09_diagnostico_cache_e_grants.sql.</p>;
  }
  if (!positions.length) return <p className="text-sm text-foreground-muted">Nenhuma conta de anúncios vinculada a este cliente.</p>;
  const tz = organization.timezone;

  return (
    <div className="space-y-6">
      {positions.map((p) => {
        const rows: Array<[string, string]> = [
          ["Modalidade", MODE_LABEL[p.mode]],
          ["Saldo pré-pago (estimativa)", money(p.prepaidBalance, p.currency)],
          ["Limite de gastos da conta", money(p.spendCap, p.currency)],
          ["Consumido do limite", p.spendCap === null ? "—" : money(p.amountSpent, p.currency)],
          ["Restante do limite", money(p.capRemaining, p.currency)],
          ["Valor a pagar à Meta", money(p.amountDue, p.currency)],
          ["Gasto ontem", money(p.yesterdaySpend, p.currency)],
          [`Média diária (${p.settings.windowDays} dias)`, money(p.dailyAverage, p.currency)],
          ["Autonomia", p.autonomyDays === null ? "Não calculada" : `${p.autonomyDays.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dia(s)`],
          ["Previsão de esgotamento", p.band === "DEPLETED" ? "Já esgotada" : br(p.depletionDate)],
          ["Última sincronização", when(p.lastSyncedAt, tz)],
          ["Última leitura de saldo", when(p.lastReadingAt, tz)],
          ["Última recarga", p.lastRecharge ? `${money(p.lastRecharge.amount, p.currency)} em ${when(p.lastRecharge.occurredAt, tz)}` : "—"],
          ["Plataforma / ID", `Meta Ads · ${p.platformId}`],
        ];
        const hidden = <input type="hidden" name="ad_account_id" value={p.accountId} />;
        return (
          <Card key={p.accountId} className="space-y-4 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="text-sm font-semibold">{p.accountName}</h3>
              <div className="flex flex-wrap gap-1 text-xs">
                {p.band && !p.stale && <span className={`rounded-md px-2 py-0.5 ${p.band === "LOW_3D" ? "bg-warning-subtle text-warning" : "bg-danger-subtle text-danger"}`}>{BAND_LABEL[p.band]}</span>}
                {p.stale && <span className="rounded-md bg-warning-subtle px-2 py-0.5 text-warning">Desatualizado</span>}
                <span className="rounded-md border border-border px-2 py-0.5 text-foreground-secondary">{SOURCE_LABEL[p.source]}</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-foreground-secondary">{p.basis === "LIMITE" ? "Disponível pelo limite de gastos" : "Saldo disponível"}</p>
              <p className="text-2xl font-semibold">{money(p.available, p.currency)}</p>
              {p.note && <p className="text-xs text-foreground-secondary">{p.note}</p>}
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-4">
              {rows.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-foreground-secondary">{label}</dt><dd className="break-words">{value}</dd></div>)}
            </dl>

            <div>
              <h4 className="mb-2 text-xs font-semibold">Registrar saldo, recarga ou ajuste</h4>
              <ActionForm action={addBudgetEntryAction} submit="Registrar" clearOnSuccess className="grid gap-3 sm:grid-cols-4">
                {hidden}
                <label className="text-xs">Tipo<select key={p.lastReadingAt ? "r" : "b"} name="kind" defaultValue={p.lastReadingAt ? "RECHARGE" : "BALANCE"} className={field}>{Object.entries(KIND).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="text-xs">Valor ({p.currency})<input name="amount" required inputMode="decimal" placeholder="500,00" className={field} /></label>
                <label className="text-xs">Data e hora (vazio = agora)<input type="datetime-local" name="occurred_at" className={field} /></label>
                <label className="text-xs">Observação<input name="note" maxLength={500} className={field} /></label>
              </ActionForm>
              <p className="mt-1 text-xs text-foreground-muted">Isto só registra o que já aconteceu no Gerenciador de Anúncios. Nenhum pagamento ou orçamento é alterado.</p>
            </div>

            {p.entries.length > 0 && (
              <details><summary className="cursor-pointer text-sm">Histórico ({p.entries.length})</summary>
                <ul className="mt-2 space-y-1 text-sm">{[...p.entries].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).map((e) => <li key={e.id}>{when(e.occurredAt, tz)} · {KIND[e.kind]} · {money(e.amount, p.currency)}{e.note && ` · ${e.note}`}</li>)}</ul>
              </details>
            )}
            {events.some((e) => e.ad_account_id === p.accountId) && (
              <details><summary className="cursor-pointer text-sm">Avisos gerados</summary>
                <ul className="mt-2 space-y-1 text-sm">{events.filter((e) => e.ad_account_id === p.accountId).map((e) => <li key={e.id}>{when(e.occurred_at, tz)} · {e.message}</li>)}</ul>
              </details>
            )}

            <details><summary className="cursor-pointer text-sm">Configurar controle</summary>
              <ActionForm action={saveBudgetSettingsAction} submit="Salvar configuração" className="mt-2 grid gap-3 sm:grid-cols-4">
                {hidden}
                <label className="text-xs">Modalidade<select name="payment_mode" defaultValue={p.settings.paymentMode ?? ""} className={field}><option value="">O que a Meta informar</option><option value="PREPAID">Pré-pago</option><option value="POSTPAID">Pós-pago</option></select></label>
                <label className="text-xs">Dias na média<input name="window_days" type="number" min={1} max={30} defaultValue={p.settings.windowDays} className={field} /></label>
                <label className="text-xs">Impostos sobre o consumo (%)<input name="surcharge_pct" inputMode="decimal" defaultValue={p.settings.surchargePct} className={field} /></label>
                <label className="text-xs">Lembrar a cada (h), se crítico<input name="reminder_hours" type="number" min={1} max={168} defaultValue={p.settings.reminderHours ?? ""} className={field} /></label>
                <fieldset className="col-span-full flex flex-wrap gap-3 text-xs"><legend className="mb-1">Dias sem veiculação programada</legend>{WEEKDAYS.map((d, i) => <label key={d} className="flex items-center gap-1"><input type="checkbox" name="off_weekdays" value={i} defaultChecked={p.settings.offWeekdays.includes(i)} />{d}</label>)}</fieldset>
                <label className="col-span-full flex items-center gap-2 text-xs"><input type="checkbox" name="control_enabled" defaultChecked={p.settings.controlEnabled} />Controlar a verba desta conta (alertas e Cockpit)</label>
              </ActionForm>
            </details>
          </Card>
        );
      })}
      <Card className="p-4 text-sm">
        <h3 className="text-sm font-semibold">Verba mensal combinada</h3>
        {agreed.length === 0 ? <p className="text-foreground-muted">Nenhum período de verba ativo.</p> : agreed.map((a) => <p key={a.starts_at}>{br(a.starts_at)} a {br(a.ends_at)}: {money(Number(a.planned_amount) + Number(a.extra_adjustments), positions[0].currency)}</p>)}
        <p className="mt-1 text-xs text-foreground-secondary">É o acordo com o cliente, não dinheiro na conta. Orçamentos de campanha e limite de crédito não são sincronizados.</p>
      </Card>
    </div>
  );
}
