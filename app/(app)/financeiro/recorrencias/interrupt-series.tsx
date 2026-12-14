"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { interruptSeriesAction } from "@/lib/finance/entry-actions";

export function InterruptSeries({ templateId }: { templateId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <Button type="button" variant="ghost" onClick={() => setOpen(true)}>Encerrar série</Button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
      <ConfirmDialog
        open={open}
        title="Encerrar toda a série"
        description="Interrompe todos os trechos desta recorrência e cancela os lançamentos pendentes dos meses seguintes. O mês atual, o histórico e os liquidados são preservados."
        confirmLabel="Encerrar série"
        pending={pending}
        onClose={() => setOpen(false)}
        onConfirm={() =>
          startTransition(async () => {
            const result = await interruptSeriesAction(templateId);
            setOpen(false);
            if (result.status === "error") setError(result.message ?? "Falha.");
            else router.refresh();
          })
        }
      />
    </>
  );
}
