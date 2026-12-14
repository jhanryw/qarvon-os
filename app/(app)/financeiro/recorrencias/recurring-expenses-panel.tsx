"use client";

import { useOrgToday } from "@/components/layout/org-timezone";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  createRecurringExpenseTemplateAction,
  setRecurringExpenseTemplateActiveAction,
} from "@/lib/finance/actions";
import { InterruptSeries } from "./interrupt-series";
import { EditRecurrence } from "./edit-recurrence";
import type { RecurringExpenseTemplate, FinancialCategory, CostCenter } from "@/lib/finance/queries";

function formatMoney(value: string | number): string {
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function RecurringExpensesPanel({
  initialTemplates,
  categories,
  costCenters,
}: {
  initialTemplates: RecurringExpenseTemplate[];
  categories: FinancialCategory[];
  costCenters: CostCenter[];
}) {
  const today = useOrgToday();
  const [templates, setTemplates] = useState(initialTemplates);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [supplierName, setSupplierName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [costCenterId, setCostCenterId] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDay, setDueDay] = useState("5");
  const [startsAt, setStartsAt] = useState(today);

  async function handleToggleActive(templateId: string, active: boolean) {
    setError(null);
    const result = await setRecurringExpenseTemplateActiveAction({ templateId, active });
    if (result.status === "success" && result.template) {
      setTemplates((prev) => prev.map((t) => (t.id === templateId ? result.template! : t)));
    } else {
      setError(result.message ?? "Falha ao atualizar a despesa recorrente.");
    }
  }

  async function handleCreate() {
    setError(null);
    const result = await createRecurringExpenseTemplateAction({
      supplierName,
      categoryId: categoryId || null,
      costCenterId: costCenterId || null,
      amount: Number(amount),
      dueDay: Number(dueDay),
      startsAt,
    });
    if (result.status === "success" && result.template) {
      setTemplates((prev) => [...prev, result.template!]);
      setIsCreating(false);
      setSupplierName("");
      setAmount("");
    } else {
      setError(result.message ?? "Falha ao criar despesa recorrente.");
    }
  }

  return (
    <div>
      {error && <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="mb-4 flex justify-end">
        {!isCreating && <Button type="button" onClick={() => setIsCreating(true)}>Nova despesa recorrente</Button>}
      </div>

      {isCreating && (
        <div className="mb-4 rounded-md border border-neutral-200 p-3">
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="Fornecedor" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
            <Input inputMode="decimal" placeholder="Valor mensal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Sem categoria</option>
              {categories.filter((c) => c.kind === "EXPENSE").map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <Select value={costCenterId} onChange={(e) => setCostCenterId(e.target.value)}>
              <option value="">Sem centro de custo</option>
              {costCenters.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <Input inputMode="numeric" placeholder="Dia de vencimento" value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
            <Input type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </div>
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsCreating(false)}>Cancelar</Button>
            <Button type="button" onClick={handleCreate}>Salvar</Button>
          </div>
        </div>
      )}

      <ul className="space-y-2">
        {templates.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm">
            <span>
              {t.kind === "REVENUE" ? "Receita" : "Despesa"} · {t.description ?? t.supplier_name} — {formatMoney(t.amount)}/mês · vencimento dia {t.due_day} · {t.starts_at.slice(0, 7).split("-").reverse().join("/")}
              {t.ends_at ? ` a ${t.ends_at.slice(0, 7).split("-").reverse().join("/")}` : " em diante"}
              {!t.active && <span className="ml-2 text-xs text-foreground-muted">(interrompida)</span>}
            </span>
            {t.active && <EditRecurrence template={t} categories={categories} />}
            {t.active && <InterruptSeries templateId={t.id} />}
            <Button
              type="button"
              variant="secondary"
              onClick={() => handleToggleActive(t.id, !t.active)}
            >
              {t.active ? "Interromper" : "Reativar"}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
