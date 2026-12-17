"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  updateContractStatusAction,
  generateContractVersionAction,
  terminateContractAction,
  recordContractSignatureAction,
  renewContractAction,
  listContractStatusHistoryAction,
  deleteContractAction,
} from "@/lib/contracts/actions";
import type {
  ContractWithClient,
  ContractStatus,
  ContractVersion,
  ContractStatusHistoryEntry,
} from "@/lib/contracts/queries";
import type { FinancialCategory } from "@/lib/finance/queries";
import { ContractForm } from "../contract-form";
import { ContractAmendmentsPanel, type AmendableService } from "./contract-amendments-panel";
import type { ContractAmendment } from "@/lib/contracts/amendments";
import { ContractServiceAllocationPanel } from "./contract-service-allocation-panel";

const STATUS_LABEL: Record<ContractStatus, string> = {
  DRAFT: "Minuta",
  ACTIVE: "Em vigor",
  EXPIRED: "Vencido",
  TERMINATED: "Rescindido",
};

function formatMoney(value: string | null): string {
  if (!value) return "—";
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function ContractDetail({
  initialContract,
  initialVersions,
  revenueCategories,
  amendments,
  amendableServices,
}: {
  amendments: ContractAmendment[];
  amendableServices: AmendableService[];
  initialContract: ContractWithClient;
  initialVersions: ContractVersion[];
  revenueCategories: FinancialCategory[];
}) {
  const router = useRouter();
  const [contract, setContract] = useState(initialContract);
  const [versions, setVersions] = useState(initialVersions);
  const [history, setHistory] = useState<ContractStatusHistoryEntry[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [isTerminating, setIsTerminating] = useState<ContractStatus | null>(null);
  const [terminationReason, setTerminationReason] = useState("");
  const [isSigning, setIsSigning] = useState(false);
  const [signedFileUrl, setSignedFileUrl] = useState("");
  const [signedAt, setSignedAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    void listContractStatusHistoryAction(contract.id).then((result) => {
      if (result.status === "success") setHistory(result.history ?? []);
    });
  }, [contract.id]);

  function handleActivate() {
    setError(null);
    startTransition(async () => {
      const result = await updateContractStatusAction({ contractId: contract.id, status: "ACTIVE" });
      if (result.status === "success") {
        setContract((prev) => ({ ...prev, status: "ACTIVE" }));
      } else {
        setError(result.message ?? "Falha ao ativar contrato.");
      }
    });
  }

  function handleDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteContractAction(contract.id);
      if (result.status === "success") {
        router.push("/contratos");
        router.refresh();
      } else {
        setIsDeleting(false);
        setError(result.message ?? "Falha ao excluir contrato.");
      }
    });
  }

  function handleTerminate() {
    if (!isTerminating) return;
    setError(null);
    startTransition(async () => {
      const result = await terminateContractAction({
        contractId: contract.id,
        status: isTerminating,
        reason: terminationReason.trim() || null,
      });
      if (result.status === "success" && result.contract) {
        setContract((prev) => ({ ...prev, ...result.contract! }));
        setIsTerminating(null);
        setTerminationReason("");
      } else {
        setError(result.message ?? "Falha ao encerrar o contrato.");
      }
    });
  }

  function handleRecordSignature() {
    setError(null);
    if (!signedFileUrl.trim() || !signedAt) {
      setError("Informe o link do documento assinado (Google Drive) e a data da assinatura.");
      return;
    }
    startTransition(async () => {
      const result = await recordContractSignatureAction({
        contractId: contract.id,
        signedFileUrl: signedFileUrl.trim(),
        signedAt,
      });
      if (result.status === "success" && result.contract) {
        setContract((prev) => ({ ...prev, ...result.contract! }));
        setIsSigning(false);
      } else {
        setError(result.message ?? "Falha ao registrar assinatura.");
      }
    });
  }

  function handleRenew() {
    setError(null);
    startTransition(async () => {
      const result = await renewContractAction({ contractId: contract.id });
      if (result.status === "success" && result.contractId) {
        router.push(`/contratos/${result.contractId}`);
      } else {
        setError(result.message ?? "Falha ao renovar contrato.");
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
          {contract.renewed_from_contract_id && (
            <Link
              href={`/contratos/${contract.renewed_from_contract_id}`}
              className="text-xs text-accent underline underline-offset-2"
            >
              Renovação do contrato anterior
            </Link>
          )}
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
        <div>
          <p className="text-xs text-foreground-muted">Assinatura</p>
          {contract.signed_file_url ? (
            <p className="text-foreground">
              <a href={contract.signed_file_url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
                Documento assinado
              </a>{" "}
              · {contract.signed_at ? new Date(`${contract.signed_at}T00:00:00`).toLocaleDateString("pt-BR") : "—"}
            </p>
          ) : (
            <p className="text-foreground-muted">Não registrada</p>
          )}
        </div>
        {contract.terminated_reason && (
          <div>
            <p className="text-xs text-foreground-muted">Motivo do encerramento</p>
            <p className="text-foreground">{contract.terminated_reason}</p>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {contract.status === "DRAFT" && (
          <>
            <Button type="button" variant="secondary" onClick={handleActivate} disabled={isPending}>
              Ativar contrato
            </Button>
            <Button type="button" variant="danger" onClick={() => setIsDeleting(true)} disabled={isPending}>
              Excluir
            </Button>
          </>
        )}
        {contract.status === "ACTIVE" && (
          <>
            <Button type="button" variant="secondary" onClick={() => setIsTerminating("EXPIRED")} disabled={isPending}>
              Marcar como vencido
            </Button>
            <Button type="button" variant="secondary" onClick={() => setIsTerminating("TERMINATED")} disabled={isPending}>
              Rescindir
            </Button>
            <Button type="button" variant="secondary" onClick={handleRenew} disabled={isPending}>
              Renovar (novo contrato vinculado)
            </Button>
            {!contract.signed_file_url && (
              <Button type="button" variant="secondary" onClick={() => setIsSigning(true)} disabled={isPending}>
                Registrar assinatura
              </Button>
            )}
          </>
        )}
        <Button type="button" variant="secondary" onClick={handleGenerateVersion} disabled={isPending}>
          Gerar minuta (nova versão)
        </Button>
      </div>

      {isTerminating && (
        <div className="mt-3 rounded-md border border-neutral-200 p-3">
          <p className="mb-2 text-xs font-medium text-neutral-500">
            Motivo {isTerminating === "TERMINATED" ? "da rescisão" : "do vencimento"} (opcional)
          </p>
          <Textarea rows={2} value={terminationReason} onChange={(e) => setTerminationReason(e.target.value)} />
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsTerminating(null)} disabled={isPending}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleTerminate} disabled={isPending}>
              Confirmar
            </Button>
          </div>
        </div>
      )}

      {isSigning && (
        <div className="mt-3 rounded-md border border-neutral-200 p-3">
          <p className="mb-2 text-xs font-medium text-neutral-500">
            Link do documento assinado (Google Drive) — nenhum arquivo é enviado ao Supabase
          </p>
          <Input
            placeholder="https://drive.google.com/..."
            value={signedFileUrl}
            onChange={(e) => setSignedFileUrl(e.target.value)}
            className="mb-2"
          />
          <Input type="date" value={signedAt} onChange={(e) => setSignedAt(e.target.value)} />
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsSigning(false)} disabled={isPending}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleRecordSignature} disabled={isPending}>
              Salvar
            </Button>
          </div>
        </div>
      )}

      <ContractServiceAllocationPanel
        contractId={contract.id}
        targetAmount={Number(
          contract.billing_type === "RECURRING" ? contract.monthly_value ?? 0 : contract.total_value ?? 0,
        )}
        categories={revenueCategories}
      />

      <ContractAmendmentsPanel contractId={contract.id} active={contract.status === "ACTIVE"} services={amendableServices} amendments={amendments} />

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

      <div className="mt-6">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Histórico de alterações de status</h2>
        {history.length === 0 && <p className="text-xs text-foreground-muted">Nenhuma alteração registrada.</p>}
        <ul className="space-y-1">
          {history.map((entry) => (
            <li key={entry.id} className="rounded-md border border-neutral-200 p-2 text-xs">
              {STATUS_LABEL[entry.from_status]} → {STATUS_LABEL[entry.to_status]} ·{" "}
              {new Date(entry.created_at).toLocaleString("pt-BR")}
              {entry.note && <span className="text-foreground-muted"> — {entry.note}</span>}
            </li>
          ))}
        </ul>
      </div>

      <ConfirmDialog
        open={isDeleting}
        title="Excluir contrato"
        description="Tem certeza que deseja excluir esta minuta de contrato? Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        pending={isPending}
        error={error}
        onConfirm={handleDelete}
        onClose={() => setIsDeleting(false)}
      />
    </div>
  );
}
