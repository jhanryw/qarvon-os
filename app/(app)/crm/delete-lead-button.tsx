"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, type ConfirmDialogBlocker } from "@/components/ui/confirm-dialog";
import { getLeadDeletionBlockersAction, deleteLeadAction } from "@/lib/leads/actions";

interface DeleteLeadButtonProps {
  leadId: string;
  leadName: string;
  onDeleted: () => void;
}

// Mesmo padrão de DeleteClientButton (app/(app)/clientes/[id]/delete-client-button.tsx):
// carrega os bloqueios ANTES de abrir a confirmação (Etapa 4 do pedido
// do proprietário).
export function DeleteLeadButton({ leadId, leadName, onDeleted }: DeleteLeadButtonProps) {
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [blockers, setBlockers] = useState<ConfirmDialogBlocker[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleOpen() {
    setOpen(true);
    setChecking(true);
    setError(null);
    const result = await getLeadDeletionBlockersAction(leadId);
    setChecking(false);
    if (result.status === "error") {
      setError(result.message ?? "Não foi possível verificar as dependências.");
      return;
    }
    setBlockers(result.blockers ?? []);
  }

  function handleConfirm() {
    const reason = window.prompt("Motivo da exclusão (obrigatório, fica auditado):")?.trim();
    if (!reason) { setError("Informe o motivo da exclusão."); return; }
    startTransition(async () => {
      const result = await deleteLeadAction(leadId, reason);
      if (result.status === "success") {
        setOpen(false);
        onDeleted();
      } else {
        setError(result.message ?? "Não foi possível excluir o lead.");
      }
    });
  }

  return (
    <>
      <Button type="button" variant="danger" onClick={handleOpen}>
        Excluir lead
      </Button>
      <ConfirmDialog
        open={open}
        title="Excluir lead"
        description={
          checking
            ? "Verificando dependências…"
            : `Tem certeza que deseja excluir "${leadName}"? Esta ação não pode ser desfeita.`
        }
        confirmLabel="Excluir"
        pending={isPending || checking}
        error={error}
        blockers={blockers}
        onConfirm={handleConfirm}
        onClose={() => {
          setOpen(false);
          setError(null);
          setBlockers([]);
        }}
      />
    </>
  );
}
