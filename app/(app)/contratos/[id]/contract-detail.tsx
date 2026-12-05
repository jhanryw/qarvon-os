"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  updateContractStatusAction,
  generateContractVersionAction,
} from "@/lib/contracts/actions";
import type { ContractWithClient, ContractStatus, ContractVersion } from "@/lib/contracts/queries";
import { ContractForm } from "../contract-form";

const STATUS_LABEL: Record<ContractStatus, string> = {
  DRAFT: "Minuta",
  ACTIVE: "Em vigor",
  EXPIRED: "Vencido",
  TERMINATED: "Rescindido",
};

const NEXT_STATUS: Record<ContractStatus, { status: ContractStatus; label: string }[]> = {
  DRAFT: [{ status: "ACTIVE", label: "Ativar contrato" }],
  ACTIVE: [
    { status: "EXPIRED", label: "Marcar como vencido" },
    { status: "TERMINATED", label: "Rescindir" },
  ],
  EXPIRED: [],
  TERMINATED: [],
};

function formatMoney(value: string | null): string {
  if (!value) return "—";
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function ContractDetail({
  initialContract,
  initialVersions,
}: {
  initialContract: ContractWithClient;
  initialVersions: ContractVersion[];
}) {
  const [contract, setContract] = useState(initialContract);
  const [versions, setVersions] = useState(initialVersions);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleStatusChange(status: ContractStatus) {
    setError(null);
    startTransition(async () => {
      const result = await updateContractStatusAction({ contractId: contract.id, status });
      if (result.status === "success") {
        setContract((prev) => ({ ...prev, status }));
      } else {
        setError(result.message ?? "Falha ao atualizar status.");
      }
    });
  }

  function handleGenerateVersion() {
    setError(null);
    if (!contract.template_id) {
      setError("Este contrato não tem um modelo vinculado — não é possível gerar a minuta.");
      return;
    }
    startTransition(async () => {
      const result = await generateContractVersionAction({ contractId: contract.id });
      if (result.status === "success" && result.versionNumber) {
        setVersions((prev) => [
          {
            id: `${contract.id}-${result.versionNumber}`,
            organization_id: contract.organization_id,
            contract_id: contract.id,
            version_number: result.versionNumber!,
            rendered_content: "",
            generated_by: null,
            created_at: new Date().toISOString(),
          },
          ...prev,
        ]);
      } else {
        setError(result.message ?? "Falha ao gerar a minuta.");
      }
    });
  }

  if (isEditing) {
    return (
      <div className="mx-auto max-w-4xl">
        <div className="rounded-md border border-neutral-200 p-4">
          <ContractForm
            existingContract={contract}
            onSaved={(updated) => {
              setContract(updated);
              setIsEditing(false);
            }}
            onCancel={() => setIsEditing(false)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/contratos" className="text-xs text-foreground-muted hover:underline">
        ← Contratos
      </Link>

      <div className="mt-2 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">{contract.title}</h1>
          <p className="text-sm text-foreground-muted">
            {contract.client?.trade_name ?? "Cliente não encontrado"} · {STATUS_LABEL[contract.status]}
          </p>
        </div>
        {contract.status === "DRAFT" && (
          <Button type="button" variant="secondary" onClick={() => setIsEditing(true)}>
            Editar minuta
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-4 rounded-md border border-neutral-200 p-4 text-sm">
        <div>
          <p className="text-xs text-foreground-muted">Valor</p>
          <p className="text-foreground">
            {contract.billing_type === "RECURRING"
              ? `${formatMoney(contract.monthly_value)} / mês`
              : formatMoney(contract.total_value)}
          </p>
        </div>
        <div>
          <p className="text-xs text-foreground-muted">Vigência</p>
          <p className="text-foreground">
            {contract.starts_at ?? "—"} a {contract.ends_at ?? "—"} ({contract.term_months ?? "—"} meses)
          </p>
        </div>
        <div>
          <p className="text-xs text-foreground-muted">Pagamento</p>
          <p className="text-foreground">
            {contract.payment_method ?? "—"}
            {contract.billing_day ? ` · dia ${contract.billing_day}` : ""}
          </p>
        </div>
        <div>
          <p className="text-xs text-foreground-muted">Renovação / rescisão</p>
          <p className="text-foreground">
            {contract.auto_renew ? "Renovação automática" : "Sem renovação automática"}
            {contract.termination_fee_percent ? ` · multa ${contract.termination_fee_percent}%` : ""}
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        {NEXT_STATUS[contract.status].map((next) => (
          <Button
            key={next.status}
            type="button"
            variant="secondary"
            onClick={() => handleStatusChange(next.status)}
            disabled={isPending}
          >
            {next.label}
          </Button>
        ))}
        <Button type="button" variant="secondary" onClick={handleGenerateVersion} disabled={isPending}>
          Gerar minuta (nova versão)
        </Button>
      </div>

      <div className="mt-6">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Versões da minuta</h2>
        {versions.length === 0 && (
          <p className="text-xs text-foreground-muted">Nenhuma minuta gerada ainda.</p>
        )}
        <ul className="space-y-1">
          {versions.map((version) => (
            <li key={version.id} className="flex items-center justify-between rounded-md border border-neutral-200 p-2 text-xs">
              <span>
                Versão {version.version_number} ·{" "}
                {new Date(version.created_at).toLocaleString("pt-BR")}
              </span>
              <a
                href={`/api/contratos/${contract.id}/pdf?version=${version.version_number}`}
                target="_blank"
                rel="noreferrer"
                className="text-accent underline underline-offset-2"
              >
                Abrir PDF
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
