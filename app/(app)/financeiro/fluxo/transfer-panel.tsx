"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { createTransferAction, reverseTransferAction, type EntryActionResult } from "@/lib/finance/entry-actions";
import type { Transfer } from "@/lib/finance/entries";
import type { FinancialAccount } from "@/lib/finance/queries";

export function TransferPanel({ accounts, transfers, today }: { accounts: FinancialAccount[]; transfers: Transfer[]; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const name = (id: string) => accounts.find((a) => a.id === id)?.name ?? "Conta";

  function submit(run: () => Promise<EntryActionResult>, done?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await run();
      if (result.status === "error") return setError(result.message ?? "Falha na transferência.");
      done?.();
      router.refresh();
    });
  }

  const options = accounts.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>);

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold text-foreground">Transferências entre contas</h2>
      {error && <p role="alert" className="mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <form
        className="mb-3 grid gap-2 sm:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          submit(() => createTransferAction(Object.fromEntries(new FormData(form))), () => form.reset());
        }}
      >
        <Select name="fromAccountId" required aria-label="Conta de origem">
          <option value="">Origem</option>
          {options}
        </Select>
        <Select name="toAccountId" required aria-label="Conta de destino">
          <option value="">Destino</option>
          {options}
        </Select>
        <Input name="amount" type="number" step="0.01" min="0.01" placeholder="Valor" required aria-label="Valor" />
        <Input name="transferredAt" type="date" max={today} defaultValue={today} required aria-label="Data" />
        <Button type="submit" disabled={pending}>Transferir</Button>
      </form>
      <ul className="space-y-1 text-sm">
        {transfers.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-2">
            <span className={t.reversed_at ? "text-foreground-muted line-through" : "text-foreground"}>
              {t.transferred_at.split("-").reverse().join("/")} · {name(t.from_account_id)} → {name(t.to_account_id)} ·{" "}
              {Number(t.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
            </span>
            {!t.reversed_at && (
              <Button type="button" variant="ghost" disabled={pending} onClick={() => submit(() => reverseTransferAction(t.id))}>
                Estornar
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
