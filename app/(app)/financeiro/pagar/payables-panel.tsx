"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { createPayableAction, registerPayablePaymentAction, cancelPayableAction } from "@/lib/finance/actions";
import type { PayableWithPaidAmount, FinancialAccount, FinancialCategory, CostCenter } from "@/lib/finance/queries";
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

function isOverdue(p: PayableWithPaidAmount): boolean {
  return p.status !== "PAID" && p.status !== "CANCELLED" && p.due_date < new Date().toISOString().slice(0, 10);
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
  const [payables, setPayables] = useState(initialPayables);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);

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
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));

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
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${isOverdue(p) ? "bg-red-100 text-red-700" : "bg-neutral-100 text-neutral-600"}`}>
                {isOverdue(p) ? "Vencida" : STATUS_LABEL[p.status]}
              </span>
            </div>
            {p.status !== "PAID" && p.status !== "CANCELLED" && (
              <div className="mt-2 flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setPayingId(p.id)}>Registrar pagamento</Button>
                {Number(p.paidAmount) === 0 && (
                  <Button type="button" variant="secondary" onClick={() => handleCancel(p.id)}>Cancelar</Button>
                )}
              </div>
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
    </div>
  );
}
