"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { recordReconciliationAction } from "@/lib/finance/reconciliation-actions";

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function ReconcileForm({ accounts }: { accounts: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  function submit(data: FormData) {
    start(async () => {
      const r = await recordReconciliationAction({ accountId: data.get("accountId"), informedBalance: data.get("informedBalance"), note: data.get("note") });
      if (r.status === "error" || !r.result) return setMessage({ error: true, text: r.message ?? "Falha na conferência." });
      const d = r.result.difference;
      setMessage({
        error: d !== 0,
        text: d === 0 ? "Saldo confere com o sistema." : `Divergência de ${money(d)} (sistema ${money(r.result.systemBalance)}). Nenhum lançamento foi criado: investigue e corrija pelos lançamentos.`,
      });
      router.refresh();
    });
  }

  return (
    <form action={submit} className="mb-3 grid gap-2 sm:grid-cols-4">
      <Select name="accountId" required aria-label="Conta">
        <option value="">Conta</option>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </Select>
      <Input name="informedBalance" type="number" step="0.01" required placeholder="Saldo real hoje" aria-label="Saldo real" />
      <Input name="note" maxLength={500} placeholder="Observação (opcional)" aria-label="Observação" />
      <Button type="submit" disabled={pending}>Conferir</Button>
      {message && (
        <p role="status" className={`sm:col-span-4 rounded-md px-3 py-2 text-sm ${message.error ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>{message.text}</p>
      )}
    </form>
  );
}
