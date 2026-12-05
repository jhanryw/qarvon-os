"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  listContractServiceAllocationsAction,
  saveContractServiceAllocationsAction,
} from "@/lib/finance/actions";
import type { ContractServiceAllocation } from "@/lib/finance/allocations";
import type { FinancialCategory } from "@/lib/finance/queries";

function formatMoney(value: string | number): string {
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Rateio da mensalidade/valor contratual por categoria financeira
// (docs/DECISIONS.md #43) — uma única cobrança ao cliente, classificada
// internamente por serviço para a DRE. A soma precisa bater exatamente
// com targetAmount; editar aqui nunca muda classificações já geradas.
export function ContractServiceAllocationPanel({
  contractId,
  targetAmount,
  categories,
}: {
  contractId: string;
  targetAmount: number;
  categories: FinancialCategory[];
}) {
  const [allocations, setAllocations] = useState<ContractServiceAllocation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    void listContractServiceAllocationsAction(contractId).then((result) => {
      if (result.status === "success") setAllocations(result.allocations ?? []);
    });
  }, [contractId]);

  if (allocations === null) return null;
  if (allocations.length === 0) return null;

  const total = allocations.reduce((sum, a) => sum + Number(a.allocatedAmount), 0);
  const matches = Math.abs(total - targetAmount) <= 0.01;

  function updateAllocation(contractServiceId: string, patch: Partial<ContractServiceAllocation>) {
    setAllocations((prev) =>
      (prev ?? []).map((a) => (a.contractServiceId === contractServiceId ? { ...a, ...patch } : a)),
    );
  }

  async function handleSave() {
    setError(null);
    setMessage(null);
    setIsSaving(true);
    const result = await saveContractServiceAllocationsAction({
      contractId,
      allocations: (allocations ?? []).map((a) => ({
        contractServiceId: a.contractServiceId,
        allocatedAmount: Number(a.allocatedAmount),
        categoryId: a.categoryId,
      })),
    });
    setIsSaving(false);
    if (result.status === "success") {
      setMessage("Rateio salvo.");
    } else {
      setError(result.message ?? "Falha ao salvar rateio.");
    }
  }

  return (
    <div className="mt-6 rounded-md border border-neutral-200 p-4">
      <h2 className="mb-1 text-sm font-semibold text-foreground">Classificação financeira da mensalidade</h2>
      <p className="mb-3 text-xs text-foreground-muted">
        Distribua o valor do contrato entre os serviços vinculados — cada um usa sua categoria financeira
        padrão, a não ser que você escolha outra aqui. A soma precisa ser igual ao valor cobrado do cliente.
        Isso não gera cobranças adicionais, só classifica a receita na DRE.
      </p>

      {error && <p role="alert" className="mb-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {message && <p role="status" className="mb-2 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">{message}</p>}

      <div className="space-y-2">
        {allocations.map((a) => (
          <div key={a.contractServiceId} className="grid grid-cols-3 gap-2 text-xs">
            <span className="flex items-center text-foreground">{a.serviceTypeName}</span>
            <Input
              inputMode="decimal"
              value={a.allocatedAmount}
              onChange={(e) => updateAllocation(a.contractServiceId, { allocatedAmount: e.target.value })}
            />
            <Select
              value={a.categoryId ?? ""}
              onChange={(e) => updateAllocation(a.contractServiceId, { categoryId: e.target.value || null })}
            >
              <option value="">
                {a.defaultCategoryId
                  ? `Usar categoria padrão do serviço`
                  : "Sem categoria (pendente de classificação)"}
              </option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </div>
        ))}
      </div>

      <p className={`mt-2 text-xs ${matches ? "text-foreground-muted" : "text-red-700"}`}>
        Total rateado: {formatMoney(total)} de {formatMoney(targetAmount)} {matches ? "" : "— precisa bater exatamente"}
      </p>

      <div className="mt-2 flex justify-end">
        <Button type="button" onClick={handleSave} disabled={isSaving || !matches}>
          Salvar rateio
        </Button>
      </div>
    </div>
  );
}
