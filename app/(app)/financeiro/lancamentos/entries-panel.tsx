"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { registerPayablePaymentAction, registerReceivablePaymentAction } from "@/lib/finance/actions";
import {
  correctPaymentAction,
  createEntryAction,
  createRecurringEntryAction,
  removeEntryAction,
  reversePaymentAction,
  updateEntryAction,
} from "@/lib/finance/entry-actions";
import { PAYMENT_METHODS } from "@/lib/finance/entry-schemas";
import type { Entry, EntryFilters, EntryStatus, EntryType } from "@/lib/finance/entries";
import type { CostCenter, FinancialAccount, FinancialCategory } from "@/lib/finance/queries";

const STATUS_LABEL: Record<EntryStatus, string> = {
  PENDING: "Pendente",
  SCHEDULED: "Agendado",
  OVERDUE: "Vencido",
  PARTIAL: "Parcial",
  PAID: "Liquidado",
  CANCELLED: "Cancelado",
};

const SOURCE_LABEL: Record<Entry["source"], string> = {
  CONTRACT: "contrato",
  RECURRENCE: "recorrente",
  IMPORTED: "importado",
  MANUAL: "manual",
};

const money = (v: number | string) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const day = (v: string) => v.split("-").reverse().join("/");
const openAmount = (e: Entry) => (e.status === "CANCELLED" ? 0 : Math.max(Math.round((e.amount - e.paid) * 100), 0) / 100);

interface Props {
  entries: Entry[];
  filters: EntryFilters;
  accounts: FinancialAccount[];
  categories: FinancialCategory[];
  costCenters: CostCenter[];
  clients: Array<{ id: string; name: string; internal: boolean }>;
  today: string;
  openNew: boolean;
}

type ActionResult = { status: "success" | "error" | "idle"; message?: string };

export function EntriesPanel(props: Props) {
  const { entries, filters, accounts, categories, clients, today } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ entry: Entry | null; requestId: string } | null>(
    props.openNew ? { entry: null, requestId: "" } : null,
  );
  const [settling, setSettling] = useState<Entry | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  // operação com motivo obrigatório (trilha de auditoria)
  const [reasoned, setReasoned] = useState<
    | { kind: "cancel" | "delete"; entry: Entry }
    | { kind: "reverse" | "correct"; entry: Entry; paymentId: string }
    | null
  >(null);
  const history = entries.find((e) => e.id === historyId) ?? null;
  const activeAccounts = accounts.filter((a) => a.active);
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? "Conta";

  function submit(run: () => Promise<ActionResult>, done: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await run();
      if (result.status === "success") {
        done();
        router.refresh();
      } else {
        setError(result.message ?? "Não foi possível concluir a operação.");
      }
    });
  }

  const totals = (type: EntryType) =>
    entries
      .filter((e) => e.type === type && e.status !== "CANCELLED")
      .reduce((t, e) => ({ total: t.total + e.amount, paid: t.paid + e.paid, open: t.open + openAmount(e) }), {
        total: 0,
        paid: 0,
        open: 0,
      });

  const alert = error && (
    <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {error}
    </p>
  );

  const rowActions = (e: Entry) => (
    <>

                  {e.status !== "PAID" && e.status !== "CANCELLED" && (
                    <Button type="button" variant="ghost" onClick={() => setSettling(e)}>
                      {e.type === "REVENUE" ? "Receber" : "Pagar"}
                    </Button>
                  )}
                  {e.status !== "CANCELLED" && (
                    <Button type="button" variant="ghost" onClick={() => setForm({ entry: e, requestId: "" })}>Editar</Button>
                  )}
                  {e.payments.length > 0 && (
                    <Button type="button" variant="ghost" onClick={() => setHistoryId(e.id)}>Histórico</Button>
                  )}
                  {e.status !== "CANCELLED" && e.paid === 0 && (
                    <Button type="button" variant="ghost" onClick={() => setReasoned({ kind: "cancel", entry: e })}>
                      Cancelar
                    </Button>
                  )}
                  {(e.source === "MANUAL" || e.source === "IMPORTED") && e.payments.length === 0 && (
                    <Button type="button" variant="ghost" onClick={() => setReasoned({ kind: "delete", entry: e })}>
                      Excluir
                    </Button>
                  )}
    </>
  );

  return (
    <div>
      <form method="get" className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-5">
        <Input type="date" name="from" defaultValue={filters.from} aria-label="De" />
        <Input type="date" name="to" defaultValue={filters.to} aria-label="Até" />
        <Select name="basis" defaultValue={filters.basis} aria-label="Base do período">
          <option value="due">Por vencimento</option>
          <option value="competence">Por competência</option>
        </Select>
        <Select name="type" defaultValue={filters.type ?? ""} aria-label="Tipo">
          <option value="">Receitas e despesas</option>
          <option value="REVENUE">Receitas</option>
          <option value="EXPENSE">Despesas</option>
        </Select>
        <Select name="status" defaultValue={filters.status ?? ""} aria-label="Status">
          <option value="">Todos os status</option>
          <option value="OPEN">Em aberto</option>
          {Object.entries(STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
        <Select name="categoryId" defaultValue={filters.categoryId ?? ""} aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
        <Select name="accountId" defaultValue={filters.accountId ?? ""} aria-label="Conta">
          <option value="">Todas as contas</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </Select>
        <Select name="clientId" defaultValue={filters.clientId ?? ""} aria-label="Cliente">
          <option value="">Todos os clientes</option>
          <option value="none">Sem cliente</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
        <Button type="submit" variant="secondary">Filtrar</Button>
        <Button type="button" onClick={() => setForm({ entry: null, requestId: "" })}>Novo lançamento</Button>
      </form>

      {!form && !settling && !history && alert}

      <div className="mb-3 grid gap-2 text-xs text-foreground-muted sm:grid-cols-2">
        {(["REVENUE", "EXPENSE"] as const).map((type) => {
          const t = totals(type);
          return (
            <p key={type} className="rounded-md border border-border px-3 py-2">
              {type === "REVENUE" ? "Receitas" : "Despesas"}: {money(t.total)} · liquidado {money(t.paid)} · em aberto{" "}
              {money(t.open)}
            </p>
          );
        })}
      </div>

      {/* Mobile: cartões (a tabela de 6 colunas só cabe a partir de md) */}
      <ul className="space-y-2 md:hidden">
        {entries.map((e) => (
          <li key={e.id} className="rounded-md border border-border p-3">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-foreground">{e.description}</p>
              <p className={`whitespace-nowrap text-sm font-medium ${e.type === "REVENUE" ? "text-green-700" : "text-red-700"}`}>{e.type === "REVENUE" ? "+" : "−"} {money(e.amount)}</p>
            </div>
            <p className="mt-1 text-xs text-foreground-muted">
              {[`vence ${day(e.dueDate)}`, e.clientName ?? "Sem cliente", categories.find((c) => c.id === e.categoryId)?.name ?? "Sem categoria"].filter(Boolean).join(" · ")}
            </p>
            <p className={`mt-1 text-xs ${e.status === "OVERDUE" ? "text-red-700" : "text-foreground-secondary"}`}>
              {STATUS_LABEL[e.status]}{e.paid > 0 && e.paid < e.amount ? ` · liquidado ${money(e.paid)}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">{rowActions(e)}</div>
          </li>
        ))}
        {entries.length === 0 && <li className="px-3 py-6 text-center text-sm text-foreground-muted">Nenhum lançamento neste filtro.</li>}
      </ul>

      <div className="hidden overflow-x-auto rounded-md border border-border md:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-foreground-muted">
              <th className="px-3 py-2">Vencimento</th>
              <th className="px-3 py-2">Descrição</th>
              <th className="px-3 py-2">Categoria</th>
              <th className="px-3 py-2 text-right">Valor</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-b border-border-subtle align-top">
                <td className="px-3 py-2 whitespace-nowrap">{day(e.dueDate)}</td>
                <td className="px-3 py-2">
                  <p className="text-foreground">{e.description}</p>
                  <p className="text-xs text-foreground-muted">
                    {[e.clientName ?? "Sem cliente", e.counterparty, SOURCE_LABEL[e.source], `competência ${day(e.competenceDate)}`,
                      e.scheduledFor && `agendado ${day(e.scheduledFor)}`].filter(Boolean).join(" · ")}
                  </p>
                </td>
                <td className="px-3 py-2 text-foreground-muted">
                  {categories.find((c) => c.id === e.categoryId)?.name ?? "Sem categoria"}
                </td>
                <td className={`px-3 py-2 text-right whitespace-nowrap ${e.type === "REVENUE" ? "text-green-700" : "text-red-700"}`}>
                  {e.type === "REVENUE" ? "+" : "−"} {money(e.amount)}
                  {e.paid > 0 && e.paid < e.amount && <p className="text-xs text-foreground-muted">liquidado {money(e.paid)}</p>}
                </td>
                <td className={`px-3 py-2 ${e.status === "OVERDUE" ? "text-red-700" : "text-foreground"}`}>{STATUS_LABEL[e.status]}</td>
                <td className="px-3 py-1 text-right whitespace-nowrap">
                  {rowActions(e)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {entries.length === 0 && <p className="px-3 py-6 text-center text-sm text-foreground-muted">Nenhum lançamento neste filtro.</p>}
      </div>

      <Sheet open={form !== null} onClose={() => setForm(null)} title={form?.entry ? "Editar lançamento" : "Novo lançamento"}>
        {form && (
          <>
            {alert}
            <EntryForm {...props} activeAccounts={activeAccounts} entry={form.entry} pending={pending} submit={submit} close={() => setForm(null)} />
          </>
        )}
      </Sheet>

      <Sheet open={settling !== null} onClose={() => setSettling(null)} title={settling?.type === "REVENUE" ? "Registrar recebimento" : "Registrar pagamento"}>
        {settling && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const payment = {
                financialAccountId: data.get("accountId"),
                amount: data.get("amount"),
                paidAt: data.get("paidAt"),
              };
              submit(
                () =>
                  settling.type === "REVENUE"
                    ? registerReceivablePaymentAction({ ...payment, receivableId: settling.id })
                    : registerPayablePaymentAction({ ...payment, payableId: settling.id }),
                () => setSettling(null),
              );
            }}
          >
            {alert}
            <p className="text-sm text-foreground">
              {settling.description} — em aberto {money(openAmount(settling))}
            </p>
            <Field label="Conta financeira">
              <Select name="accountId" required>
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Valor">
              <Input name="amount" type="number" step="0.01" min="0.01" max={openAmount(settling)} defaultValue={openAmount(settling)} required />
            </Field>
            <Field label="Data efetiva">
              <Input name="paidAt" type="date" max={today} defaultValue={today} required />
            </Field>
            <Button type="submit" disabled={pending}>Confirmar</Button>
          </form>
        )}
      </Sheet>

      <Sheet open={history !== null} onClose={() => setHistoryId(null)} title="Histórico de liquidações">
        {history && (
          <ul className="space-y-2 text-sm">
            {alert}
            {history.payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2">
                <span className={p.reversed_at ? "text-foreground-muted line-through" : "text-foreground"}>
                  {money(p.amount)} em {day(p.paid_at)} · {accountName(p.financial_account_id)}
                  {p.reversed_at && " (estornado)"}
                </span>
                {!p.reversed_at && (
                  <span className="whitespace-nowrap">
                    <Button type="button" variant="ghost" onClick={() => setReasoned({ kind: "correct", entry: history, paymentId: p.id })}>
                      Corrigir
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => setReasoned({ kind: "reverse", entry: history, paymentId: p.id })}>
                      Estornar
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      <Sheet
        open={reasoned !== null}
        onClose={() => setReasoned(null)}
        title={
          reasoned?.kind === "cancel" ? "Cancelar lançamento"
            : reasoned?.kind === "delete" ? "Excluir lançamento"
              : reasoned?.kind === "reverse" ? "Estornar liquidação" : "Corrigir liquidação"
        }
      >
        {reasoned && (
          <form
            className="space-y-3"
            onSubmit={(ev) => {
              ev.preventDefault();
              const data = new FormData(ev.currentTarget);
              const base = { type: reasoned.entry.type, reason: data.get("reason") };
              submit(
                () =>
                  !("paymentId" in reasoned)
                    ? removeEntryAction({ ...base, id: reasoned.entry.id, mode: reasoned.kind === "cancel" ? "CANCEL" : "DELETE" })
                    : reasoned.kind === "reverse"
                      ? reversePaymentAction({ ...base, paymentId: reasoned.paymentId })
                      : correctPaymentAction({ ...base, paymentId: reasoned.paymentId, accountId: data.get("accountId"), paidAt: data.get("paidAt") }),
                () => setReasoned(null),
              );
            }}
          >
            {alert}
            <p className="text-sm text-foreground">
              {reasoned.entry.description}.{" "}
              {reasoned.kind === "cancel" && "Deixa de contar nas métricas; o registro é preservado."}
              {reasoned.kind === "delete" && "Remove o lançamento (sem histórico de pagamento). Só a trilha de auditoria permanece. Não pode ser desfeito."}
              {reasoned.kind === "reverse" && "O pagamento original é mantido como estornado e o status é recalculado."}
              {reasoned.kind === "correct" && "Estorna o pagamento e registra outro com o mesmo valor, na mesma operação."}
            </p>
            {reasoned.kind === "correct" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Conta correta">
                  <Select name="accountId" required>
                    {activeAccounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Data efetiva correta">
                  <Input name="paidAt" type="date" max={today} defaultValue={today} required />
                </Field>
              </div>
            )}
            <Field label="Motivo (obrigatório)">
              <Input name="reason" required minLength={3} maxLength={500} />
            </Field>
            <Button type="submit" disabled={pending}>Confirmar</Button>
          </form>
        )}
      </Sheet>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Label className="block">
      <span className="mb-1 block">{label}</span>
      {children}
    </Label>
  );
}

function EntryForm({
  entry,
  categories,
  clients,
  costCenters,
  activeAccounts,
  today,
  pending,
  submit,
  close,
}: Props & {
  entry: Entry | null;
  activeAccounts: FinancialAccount[];
  pending: boolean;
  submit: (run: () => Promise<ActionResult>, done: () => void) => void;
  close: () => void;
}) {
  const [type, setType] = useState<EntryType>(entry?.type ?? "EXPENSE");
  const [recurring, setRecurring] = useState(false);
  const [status, setStatus] = useState<"PENDING" | "SCHEDULED" | "PAID">("PENDING");
  // um id por abertura do formulário: reenvio não duplica o lançamento
  const [requestId] = useState(() => (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : ""));
  const locked = !!entry?.generated;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const values = {
      ...data,
      type,
      // campos desabilitados não vão no FormData
      amount: data.amount ?? entry?.amount,
      competenceDate: data.competenceDate ?? entry?.competenceDate,
      clientId: locked ? entry!.clientId : data.clientId,
    };
    submit(
      () =>
        entry
          ? updateEntryAction({ ...values, id: entry.id })
          : recurring
            ? createRecurringEntryAction(values)
            : createEntryAction({ ...values, status, requestId }),
      close,
    );
  }

  return (
    <form className="space-y-3" onSubmit={onSubmit}>
      {!entry && (
        <>
          <Field label="Tipo">
            <Select value={type} onChange={(e) => setType(e.target.value as EntryType)}>
              <option value="EXPENSE">Despesa</option>
              <option value="REVENUE">Receita</option>
            </Select>
          </Field>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} />
            Repetir todo mês
          </label>
        </>
      )}
      <Field label="Descrição">
        <Input name="description" defaultValue={entry?.description} required maxLength={500} />
      </Field>
      <Field label="Categoria">
        <Select key={type} name="categoryId" defaultValue={entry?.categoryId ?? ""} required>
          <option value="">Escolha</option>
          {categories
            .filter((c) => c.kind === type && (c.active || c.id === entry?.categoryId))
            .map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
        </Select>
      </Field>
      <Field label="Valor">
        <Input name="amount" type="number" step="0.01" min="0.01" defaultValue={entry?.amount} disabled={locked} required />
      </Field>

      {recurring ? (
        <div className="grid grid-cols-3 gap-2">
          <Field label="Dia do venc."><Input name="dueDay" type="number" min={1} max={31} required /></Field>
          <Field label="Início"><Input name="startsAt" type="date" defaultValue={today} required /></Field>
          <Field label="Fim (opcional)"><Input name="endsAt" type="date" /></Field>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Competência">
            <Input name="competenceDate" type="date" defaultValue={entry?.competenceDate ?? today} disabled={locked} required />
          </Field>
          <Field label="Vencimento">
            <Input name="dueDate" type="date" defaultValue={entry?.dueDate ?? today} required />
          </Field>
        </div>
      )}
      {locked && <p className="text-xs text-foreground-muted">Gerado por contrato ou recorrência: valor, competência e cliente são fixos.</p>}

      <Field label="Cliente (opcional)">
        <Select name="clientId" defaultValue={entry?.clientId ?? ""} disabled={locked}>
          <option value="">Sem cliente</option>
          {clients
            .filter((c) => type === "EXPENSE" || !c.internal)
            .map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
        </Select>
      </Field>
      <Field label={type === "REVENUE" ? "Pagador (opcional)" : "Fornecedor / beneficiário (opcional)"}>
        <Input name="counterparty" defaultValue={entry?.counterparty ?? ""} maxLength={200} />
      </Field>
      {type === "EXPENSE" && costCenters.length > 0 && (
        <Field label="Centro de custo (opcional)">
          <Select name="costCenterId" defaultValue={entry?.costCenterId ?? ""}>
            <option value="">Nenhum</option>
            {costCenters.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
        </Field>
      )}

      {!recurring && (
        <>
          <Field label="Forma de pagamento">
            <Select name="paymentMethod" defaultValue={entry?.paymentMethod ?? ""}>
              <option value="">Não informada</option>
              {Object.entries(PAYMENT_METHODS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </Field>
          {!entry && (
            <Field label="Situação">
              <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                <option value="PENDING">Pendente</option>
                <option value="SCHEDULED">Agendado (ainda não liquidado)</option>
                <option value="PAID">{type === "REVENUE" ? "Já recebido" : "Já pago"}</option>
              </Select>
            </Field>
          )}
          {(entry ? entry.status !== "PAID" : status === "SCHEDULED") && (
            <Field label="Data agendada">
              <Input name="scheduledFor" type="date" defaultValue={entry?.scheduledFor ?? ""} required={!entry} />
            </Field>
          )}
          {!entry && status === "PAID" && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Conta financeira">
                <Select name="accountId" required>
                  <option value="">Escolha</option>
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Data efetiva">
                <Input name="paidAt" type="date" max={today} defaultValue={today} required />
              </Field>
            </div>
          )}
          <Field label="Observações">
            <Input name="notes" defaultValue={entry?.notes ?? ""} maxLength={2000} />
          </Field>
        </>
      )}
      {recurring && (
        <p className="text-xs text-foreground-muted">
          O lançamento de cada mês é criado por &quot;Gerar contas do mês&quot; ou pela rotina automática, sempre como pendente.
        </p>
      )}
      {entry && (
        <Field label="Motivo da alteração (obrigatório)">
          <Input name="reason" required minLength={3} maxLength={500} />
        </Field>
      )}
      <Button type="submit" disabled={pending}>Salvar</Button>
    </form>
  );
}
