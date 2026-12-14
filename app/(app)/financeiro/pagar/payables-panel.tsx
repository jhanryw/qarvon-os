"use client";

import { useOrgToday } from "@/components/layout/org-timezone";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  createPayableAction,
  registerPayablePaymentAction,
  cancelPayableAction,
  reversePayablePaymentAction,
  listPayablePaymentsAction,
} from "@/lib/finance/actions";
import type { PayableWithPaidAmount, FinancialAccount, FinancialCategory, CostCenter, PaymentEntry } from "@/lib/finance/queries";
import type { Client } from "@/lib/clients/queries";

const STATUS_LABEL: Record<PayableWithPaidAmount["status"], string> = {
  PENDING: "Pendente",
  PARTIALLY_PAID: "Parcial",
  PAID: "Pago",
  CANCELLED: "Cancelada",
};

function formatMoney(value: string | number): string {
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function isOverdue(p: PayableWithPaidAmount, today: string): boolean {
  return p.status !== "PAID" && p.status !== "CANCELLED" && p.due_date < today;
}

export function PayablesPanel({
  initialPayables,
  accounts,
  categories,
  costCenters,
  clients,
}: {
  initialPayables: PayableWithPaidAmount[];
  accounts: FinancialAccount[];
  categories: FinancialCategory[];
  costCenters: CostCenter[];
  clients: Client[];
}) {
  const today = useOrgToday();
  const [payables, setPayables] = useState(initialPayables);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [paymentsByPayable, setPaymentsByPayable] = useState<Record<string, PaymentEntry[]>>({});
  const [reversing, setReversing] = useState<{ payableId: string; paymentId: string } | null>(null);
  const [isReversing, setIsReversing] = useState(false);

  const [supplierName, setSupplierName] = useState("");
  const [clientId, setClientId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [costCenterId, setCostCenterId] = useState("");
  const [description, setDescription] = useState("");
  const [competenceDate, setCompetenceDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [amount, setAmount] = useState("");

  const [paymentAccountId, setPaymentAccountId] = useState(accounts[0]?.id ?? "");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(today);

  function reload(updated: PayableWithPaidAmount) {
    setPayables((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
  }

  async function handleCreate() {
    setError(null);
    const result = await createPayableAction({
      supplierName,
      clientId: clientId || null,
      categoryId: categoryId || null,
      costCenterId: costCenterId || null,
      description,
      competenceDate,
      dueDate,
      amount: Number(amount),
    });
    if (result.status === "success") {
      window.location.reload();
    } else {
      setError(result.message ?? "Falha ao criar conta a pagar.");
    }
  }

  async function handlePay(payableId: string) {
    setError(null);
    const result = await registerPayablePaymentAction({
      payableId,
      financialAccountId: paymentAccountId,
      amount: Number(paymentAmount),
      paidAt: paymentDate,
    });
    if (result.status === "success" && result.payable) {
      reload(result.payable as PayableWithPaidAmount);
      setPayingId(null);
      setPaymentAmount("");
    } else {
      setError(result.message ?? "Falha ao registrar pagamento.");
    }
  }

  async function handleCancel(payableId: string) {
    setError(null);
    const result = await cancelPayableAction({ payableId });
    if (result.status === "success" && result.payable) {
      reload(result.payable as PayableWithPaidAmount);
    } else {
      setError(result.message ?? "Falha ao cancelar.");
    }
  }

  async function toggleExpanded(payableId: string) {
    if (expandedId === payableId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(payableId);
    if (!paymentsByPayable[payableId]) {
      const result = await listPayablePaymentsAction(payableId);
      if (result.status === "success") {
        setPaymentsByPayable((prev) => ({ ...prev, [payableId]: result.payments ?? [] }));
      } else {
        setError(result.message ?? "Falha ao carregar os pagamentos.");
      }
    }
  }

  async function handleReverse() {
    if (!reversing) return;
    const { payableId, paymentId } = reversing;
    setError(null);
    setIsReversing(true);
    const result = await reversePayablePaymentAction({ paymentId });
    setIsReversing(false);
    setReversing(null);
    if (result.status === "success" && result.payable) {
      reload(result.payable as PayableWithPaidAmount);
      const payments = await listPayablePaymentsAction(payableId);
      if (payments.status === "success") {
        setPaymentsByPayable((prev) => ({ ...prev, [payableId]: payments.payments ?? [] }));
      }
    } else {
      setError(result.message ?? "Falha ao estornar o pagamento.");
    }
  }

  return (
    <div>
      {error && <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="mb-4 flex justify-end">
        {!isCreating && <Button type="button" onClick={() => setIsCreating(true)}>Nova conta a pagar</Button>}
      </div>

      {isCreating && (
        <div className="mb-4 rounded-md border border-neutral-200 p-3">
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="Fornecedor" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
            <Input placeholder="Descrição" value={description} onChange={(e) => setDescription(e.target.value)} />
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <Select value={costCenterId} onChange={(e) => setCostCenterId(e.target.value)}>
              <option value="">Sem centro de custo</option>
              {costCenters.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Sem cliente (custo indireto)</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.trade_name}</option>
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
        {payables.map((p) => (
          <li key={p.id} className="rounded-md border border-neutral-200 p-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">{p.supplier_name} — {p.description}</p>
                <p className="text-xs text-foreground-muted">
                  Competência {p.competence_date} · Vencimento {p.due_date} · {formatMoney(p.amount)}
                  {Number(p.paidAmount) > 0 && ` · pago ${formatMoney(p.paidAmount)}`}
                </p>
              </div>
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${isOverdue(p, today) ? "bg-red-100 text-red-700" : "bg-neutral-100 text-neutral-600"}`}>
                {isOverdue(p, today) ? "Vencida" : STATUS_LABEL[p.status]}
              </span>
            </div>
            <div className="mt-2 flex gap-2">
              {p.status !== "PAID" && p.status !== "CANCELLED" && (
                <Button type="button" variant="secondary" onClick={() => setPayingId(p.id)}>Registrar pagamento</Button>
              )}
              {p.status !== "CANCELLED" && Number(p.paidAmount) === 0 && (
                <Button type="button" variant="secondary" onClick={() => handleCancel(p.id)}>Cancelar</Button>
              )}
              {Number(p.paidAmount) > 0 && (
                <Button type="button" variant="ghost" onClick={() => toggleExpanded(p.id)}>
                  {expandedId === p.id ? "Ocultar pagamentos" : "Ver pagamentos"}
                </Button>
              )}
            </div>
            {expandedId === p.id && (
              <ul className="mt-2 space-y-1 border-t border-border-subtle pt-2">
                {(paymentsByPayable[p.id] ?? []).map((payment) => (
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
                        onClick={() => setReversing({ payableId: p.id, paymentId: payment.id })}
                      >
                        Estornar
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {payingId === p.id && (
              <div className="mt-2 flex gap-2">
                <Select value={paymentAccountId} onChange={(e) => setPaymentAccountId(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </Select>
                <Input inputMode="decimal" placeholder="Valor pago" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} />
                <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                <Button type="button" onClick={() => handlePay(p.id)}>Confirmar</Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={reversing !== null}
        title="Estornar pagamento"
        description="Tem certeza que deseja estornar este pagamento? O status da conta será recalculado a partir dos demais pagamentos."
        confirmLabel="Estornar"
        pending={isReversing}
        onConfirm={handleReverse}
        onClose={() => setReversing(null)}
      />
    </div>
  );
}
