"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export interface ConfirmDialogBlocker {
  reason: string;
  blockingCount: number;
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  pending?: boolean;
  error?: string | null;
  /**
   * Quando presente e não-vazio, a confirmação é escondida e só se
   * mostra a lista de bloqueios — mesmo padrão em toda a aplicação:
   * nunca deixar o usuário tentar uma ação que o próprio banco vai
   * rejeitar por FK sem antes explicar o motivo (Etapa 4 do pedido do
   * proprietário: "apresentar quais registros impedem a exclusão").
   */
  blockers?: ConfirmDialogBlocker[];
  onConfirm: () => void;
  onClose: () => void;
}

// Modal central reutilizável para exclusão/cancelamento/estorno — nunca
// um center modal de biblioteca nova: mesma linguagem visual do Sheet
// (overlay escuro, cartão claro, bordas/raio do design system), só sem
// o layout de drawer lateral, por ser mais adequado a uma confirmação
// curta do que a um formulário.
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  variant = "danger",
  pending = false,
  error = null,
  blockers = [],
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const hasBlockers = blockers.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40"
        onClick={pending ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-sm rounded-lg border border-border bg-surface p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <p className="mt-2 text-sm text-foreground-secondary">{description}</p>

        {hasBlockers && (
          <ul className="mt-3 space-y-1 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
            {blockers.map((blocker) => (
              <li key={blocker.reason}>
                {blockerLabel(blocker.reason)}: {blocker.blockingCount}
              </li>
            ))}
          </ul>
        )}

        {error && !hasBlockers && (
          <p role="alert" className="mt-3 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
            {hasBlockers ? "Fechar" : cancelLabel}
          </Button>
          {!hasBlockers && (
            <Button type="button" variant={variant} onClick={onConfirm} disabled={pending}>
              {pending ? "Processando..." : confirmLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// Tradução dos `reason` devolvidos pelas RPCs get_client_deletion_blockers/
// get_lead_deletion_blockers (migration 20261209140000) para texto legível
// na UI — nomes de tabela nunca aparecem crus para o usuário final.
const BLOCKER_LABELS: Record<string, string> = {
  contracts: "Contratos",
  receivables: "Contas a receber",
  payables: "Contas a pagar",
  production_tasks: "Tarefas de produção",
  appointments: "Compromissos",
  client_services: "Serviços contratados",
  "campaigns (contas de anúncio vinculadas)": "Contas de anúncio vinculadas",
  budget_periods: "Períodos de verba",
  deals: "Negócios",
  proposals: "Propostas",
  public_booking_links: "Links de agendamento",
};

function blockerLabel(reason: string): string {
  return BLOCKER_LABELS[reason] ?? reason;
}
