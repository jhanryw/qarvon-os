"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveClientLtvAction } from "@/lib/finance/entry-actions";
import { DEFAULT_CUTOFF, type LtvRecord } from "@/lib/finance/ltv";

export function LtvForm({ clientId, record, relationshipStartedAt }: { clientId: string; record: LtvRecord | null; relationshipStartedAt: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        setMessage(null);
        startTransition(async () => {
          const result = await saveClientLtvAction({ ...data, clientId });
          setMessage({ error: result.status === "error", text: result.message ?? "Salvo." });
          if (result.status === "success") router.refresh();
        });
      }}
    >
      <Label>Início do relacionamento<Input name="relationshipStartedAt" type="date" defaultValue={relationshipStartedAt?.slice(0, 10) ?? ""} /></Label>
      <Label>Valor recebido antes do corte<Input name="historicalAmount" type="number" step="0.01" min="0" defaultValue={record?.historical_amount ?? ""} required /></Label>
      <Label>Data de corte<Input name="cutoffDate" type="date" defaultValue={record?.cutoff_date ?? DEFAULT_CUTOFF} required /></Label>
      <Label>Origem do valor<Input name="source" defaultValue={record?.source ?? ""} maxLength={300} required /></Label>
      <Label>CAC deste cliente (opcional)<Input name="acquisitionCost" type="number" step="0.01" min="0" defaultValue={record?.acquisition_cost ?? ""} /></Label>
      <Label className="sm:col-span-2">Observações<Input name="notes" defaultValue={record?.notes ?? ""} maxLength={2000} /></Label>
      <p className="text-xs text-foreground-muted sm:col-span-2">Informação gerencial: não gera receita, pagamento, caixa nem DRE. Versões anteriores ficam guardadas.</p>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>Salvar</Button>
        {message && <span role={message.error ? "alert" : "status"} className={message.error ? "text-red-700" : "text-foreground-muted"}>{message.text}</span>}
      </div>
    </form>
  );
}
