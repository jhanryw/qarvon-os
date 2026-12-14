"use client";

import { useOrgToday } from "@/components/layout/org-timezone";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  createReceivableAction,
  registerReceivablePaymentAction,
  cancelReceivableAction,
  reverseReceivablePaymentAction,
  listReceivablePaymentsAction,
} from "@/lib/finance/actions";
import type { ReceivableWithClient, FinancialAccount, FinancialCategory, PaymentEntry } from "@/lib/finance/queries";
import type { Client } from "@/lib/clients/queries";

const STATUS_LABEL: Record<ReceivableWithClient["status"], string> = {
  PENDING: "Pendente",
  PARTIALLY_PAID: "Parcial",
  PAID: "Recebida",
  CANCELLED: "Cancelada",
};

function formatMoney(value: string | number): string {
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function isOverdue(r: ReceivableWithClient, today: string): boolean {
  return r.status !== "PAID" && r.status !== "CANCELLED" && r.due_date < today;
}

export function ReceivablesPanel({
  initialReceivables,
  accounts,
  clients,
  categories,
}: {
  initialReceivables: ReceivableWithClient[];
  accounts: FinancialAccount[];
  clients: Client[];
  categories: FinancialCategory[];
}) {
  const today = useOrgToday();
  const [receivables, setReceivables] = useState(initialReceivables);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [paymentsByReceivable, setPaymentsByReceivable] = useState<Record<string, PaymentEntry[]>>({});
  const [reversing, setReversing] = useState<{ receivableId: string; paymentId: string } | null>(null);
  const [isReversing, setIsReversing] = useState(false);

  const [clientId, setClientId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [competenceDate, setCompetenceDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [amount, setAmount] = useState("");

  const [paymentAccountId, setPaymentAccountId] = useState(accounts[0]?.id ?? "");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(today);

  function reload(updated: ReceivableWithClient) {
    setReceivables((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
  }

  async function handleCreate() {
    setError(null);
    const result = await createReceivableAction({
      clientId,
      categoryId: categoryId || null,
      description,
      competenceDate,
      dueDate,
      amount: Number(amount),
    });
    if (result.status === "success") {
      window.location.reload();
    } else {
      setError(result.message ?? "Falha ao criar conta a receber.");
    }
  }

  async function handlePay(receivableId: string) {
    setError(null);
    const result = await registerReceivablePaymentAction({
      receivableId,
      financialAccountId: paymentAccountId,
      amount: Number(paymentAmount),
      paidAt: paymentDate,
    });
    if (result.status === "success" && result.receivable) {
      reload(result.receivable as ReceivableWithClient);
      setPayingId(null);
      setPaymentAmount("");
    } else {
      setError(result.message ?? "Falha ao registrar recebimento.");
    }
  }

  async function handleCancel(receivableId: string) {
    setError(null);
    const result = await cancelReceivableAction({ receivableId });
    if (result.status === "success" && result.receivable) {
      reload(result.receivable as ReceivableWithClient);
    } else {
      setError(result.message ?? "Falha ao cancelar.");
    }
  }

  async function toggleExpanded(receivableId: string) {
    if (expandedId === receivableId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(receivableId);
    if (!paymentsByReceivable[receivableId]) {
      const result = await listReceivablePaymentsAction(receivableId);
      if (result.status === "success") {
        setPaymentsByReceivable((prev) => ({ ...prev, [receivableId]: result.payments ?? [] }));
      } else {
        setError(result.message ?? "Falha ao carregar os recebimentos.");
      }
    }
  }

  async function handleReverse() {
    if (!reversing) return;
    const { receivableId, paymentId } = reversing;
    setError(null);
    setIsReversing(true);
    const result = await reverseReceivablePaymentAction({ paymentId });
    setIsReversing(false);
    setReversing(null);
    if (result.status === "success" && result.receivable) {
      reload(result.receivable as ReceivableWithClient);
      const payments = await listReceivablePaymentsAction(receivableId);
      if (payments.status === "success") {
        setPaymentsByReceivable((prev) => ({ ...prev, [receivableId]: payments.payments ?? [] }));
      }
    } else {
      setError(result.message ?? "Falha ao estornar o recebimento.");
    }
  }

  return (
    <div>
      {error && <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="mb-4 flex justify-end">
        {!isCreating && <Button type="button" onClick={() => setIsCreating(true)}>Nova conta a receber</Button>}
      </div>

      {isCreating && (
        <div className="mb-4 rounded-md border border-neutral-200 p-3">
          <div className="grid grid-cols-2 gap-2">
            <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Selecione o cliente</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.trade_name}</option>
              ))}
            </Select>
            <Input placeholder="Descrição" value={description} onChange={(e) => setDescription(e.target.value)} />
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <Input type="date" placeholder="Competência" value={competenceDate} onChange={(e) => setCompetenceDate(e.target.value)} />
            <Input type="date" placeholder="Vencimento" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            <Input inputMode="decimal" placeholder="Valor" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsCreating(false)}>Cancelar</Button>
            <Button type="button" onClick={handleCreate}>Salvar</Button>
          </div>
        </div>
      )}

      <ul className="space-y-2">
        {receivables.map((r) => (
          <li key={r.id} className="rounded-md border border-neutral-200 p-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">
                  {r.client?.trade_name ?? "Cliente"} — {r.description}
                </p>
                <p className="text-xs text-foreground-muted">
                  Competência {r.competence_date} · Vencimento {r.due_date} · {formatMoney(r.amount)}
                  {Number(r.paidAmount) > 0 && ` · recebido ${formatMoney(r.paidAmount)}`}
                </p>
              </div>
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${isOverdue(r, today) ? "bg-red-100 text-red-700" : "bg-neutral-100 text-neutral-600"}`}>
                {isOverdue(r, today) ? "Vencida" : STATUS_LABEL[r.status]}
              </span>
            </div>
            <div className="mt-2 flex gap-2">
              {r.status !== "PAID" && r.status !== "CANCELLED" && (
                <Button type="button" variant="secondary" onClick={() => setPayingId(r.id)}>Registrar recebimento</Button>
              )}
              {r.status !== "CANCELLED" && Number(r.paidAmount) === 0 && (
                <Button type="button" variant="secondary" onClick={() => handleCancel(r.id)}>Cancelar</Button>
              )}
              {Number(r.paidAmount) > 0 && (
                <Button type="button" variant="ghost" onClick={() => toggleExpanded(r.id)}>
                  {expandedId === r.id ? "Ocultar recebimentos" : "Ver recebimentos"}
                </Button>
              )}
            </div>
            {expandedId === r.id && (
              <ul className="mt-2 space-y-1 border-t border-border-subtle pt-2">
                {(paymentsByReceivable[r.id] ?? []).map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between text-xs">
                    <span className={payment.reversed_at ? "text-foreground-muted line-through" : "text-foreground"}>
                      {formatMoney(payment.amount)} em {payment.paid_at}
                      {payment.reversed_at && " (estornado)"}
                    </span>
                    {!payment.reversed_at && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-danger"
                        onClick={() => setReversing({ receivableId: r.id, paymentId: payment.id })}
                      >
                        Estornar
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {payingId === r.id && (
              <div className="mt-2 flex gap-2">
                <Select value={paymentAccountId} onChange={(e) => setPaymentAccountId(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </Select>
                <Input inputMode="decimal" placeholder="Valor recebido" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} />
                <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                <Button type="button" onClick={() => handlePay(r.id)}>Confirmar</Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={reversing !== null}
        title="Estornar recebimento"
        description="Tem certeza que deseja estornar este recebimento? O status da conta será recalculado a partir dos demais pagamentos."
        confirmLabel="Estornar"
        pending={isReversing}
        onConfirm={handleReverse}
        onClose={() => setReversing(null)}
      />
    </div>
  );
}
