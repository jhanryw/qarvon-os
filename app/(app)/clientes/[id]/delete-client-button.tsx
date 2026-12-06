"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, type ConfirmDialogBlocker } from "@/components/ui/confirm-dialog";
import {
  getClientDeletionBlockersAction,
  deleteClientAction,
} from "@/lib/clients/actions";
import type { Client } from "@/lib/clients/queries";

// Padrão: carrega os bloqueios ANTES de abrir a confirmação de
// exclusão (Etapa 4 do pedido do proprietário) — nunca deixa o usuário
// tentar excluir um cliente com dependências sem já saber o motivo.
export function DeleteClientButton({ client }: { client: Client }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [blockers, setBlockers] = useState<ConfirmDialogBlocker[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleOpen() {
    setOpen(true);
    setChecking(true);
    setError(null);
    const result = await getClientDeletionBlockersAction(client.id);
    setChecking(false);
    if (result.status === "error") {
      setError(result.message ?? "Não foi possível verificar as dependências.");
      return;
    }
    setBlockers(result.blockers ?? []);
  }

  function handleConfirm() {
    startTransition(async () => {
      const result = await deleteClientAction(client.id);
      if (result.status === "success") {
        router.push("/clientes");
        router.refresh();
      } else {
        setError(result.message ?? "Não foi possível excluir o cliente.");
      }
    });
  }

  return (
    <>
      <Button variant="danger" onClick={handleOpen}>
        Excluir
      </Button>
      <ConfirmDialog
        open={open}
        title="Excluir cliente"
        description={
          checking
            ? "Verificando dependências…"
            : `Tem certeza que deseja excluir "${client.trade_name}"? Esta ação não pode ser desfeita.`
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
