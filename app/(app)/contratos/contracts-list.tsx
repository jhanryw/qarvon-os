"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { ContractWithClient, ContractStatus } from "@/lib/contracts/queries";
import { ContractForm } from "./contract-form";

const STATUS_LABEL: Record<ContractStatus, string> = {
  DRAFT: "Minuta",
  ACTIVE: "Em vigor",
  EXPIRED: "Vencido",
  TERMINATED: "Rescindido",
};

const STATUS_TONE: Record<ContractStatus, string> = {
  DRAFT: "bg-neutral-100 text-neutral-600",
  ACTIVE: "bg-green-100 text-green-700",
  EXPIRED: "bg-amber-100 text-amber-700",
  TERMINATED: "bg-red-100 text-red-700",
};

function formatMoney(value: string | null): string {
  if (!value) return "—";
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function ContractsList({ initialContracts }: { initialContracts: ContractWithClient[] }) {
  const [contracts, setContracts] = useState(initialContracts);
  const [isCreating, setIsCreating] = useState(false);

  function handleCreated(contract: ContractWithClient) {
    setContracts((prev) => [contract, ...prev]);
    setIsCreating(false);
  }

  return (
    <div>
      <div className="mb-4 flex justify-end gap-2">
        <Link href="/contratos/modelos">
          <Button type="button" variant="secondary">
            Modelos de contrato
          </Button>
        </Link>
        {!isCreating && (
          <Button type="button" onClick={() => setIsCreating(true)}>
            Novo contrato
          </Button>
        )}
      </div>

      {isCreating && (
        <div className="mb-6 rounded-md border border-neutral-200 p-4">
          <ContractForm onSaved={handleCreated} onCancel={() => setIsCreating(false)} />
        </div>
      )}

      <ul className="space-y-2">
        {contracts.length === 0 && !isCreating && (
          <li className="text-sm text-foreground-muted">Nenhum contrato registrado ainda.</li>
        )}
        {contracts.map((contract) => (
          <li key={contract.id}>
            <Link
              href={`/contratos/${contract.id}`}
              className="flex items-center justify-between rounded-md border border-neutral-200 p-3 hover:border-accent"
            >
              <div>
                <p className="text-sm font-medium text-foreground">{contract.title}</p>
                <p className="text-xs text-foreground-muted">
                  {contract.client?.trade_name ?? "Cliente não encontrado"} ·{" "}
                  {formatMoney(contract.monthly_value ?? contract.total_value)}
                </p>
              </div>
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_TONE[contract.status]}`}>
                {STATUS_LABEL[contract.status]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
