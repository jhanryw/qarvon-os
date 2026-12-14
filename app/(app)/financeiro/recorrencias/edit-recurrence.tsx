"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useOrgToday } from "@/components/layout/org-timezone";
import { editRecurrenceAction } from "@/lib/finance/entry-actions";
import type { FinancialCategory, RecurringExpenseTemplate } from "@/lib/finance/queries";

export function EditRecurrence({ template, categories }: { template: RecurringExpenseTemplate; categories: FinancialCategory[] }) {
  const router = useRouter();
  const currentMonth = useOrgToday().slice(0, 7);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"ONE" | "FOLLOWING">("ONE");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const kind = template.kind ?? "EXPENSE";
  const startMonth = template.starts_at.slice(0, 7);

  function save(form: HTMLFormElement, skip: boolean) {
    const data = Object.fromEntries(new FormData(form));
    setError(null);
    startTransition(async () => {
      const result = await editRecurrenceAction({ ...data, templateId: template.id, scope, skip });
      if (result.status === "error") return setError(result.message ?? "Falha ao editar.");
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" onClick={() => setOpen(true)}>
        Editar
      </Button>
    );
  }
  return (
    <form
      className="mt-2 w-full space-y-2 rounded-md border border-border p-3"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        save(event.currentTarget, false);
      }}
    >
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="grid gap-2 sm:grid-cols-3">
        <Select aria-label="Alcance" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
          <option value="ONE">Somente uma ocorrência</option>
          <option value="FOLLOWING">Esta e as próximas</option>
        </Select>
        <Input aria-label="Mês da ocorrência" name="month" type="month" min={startMonth} max={template.ends_at?.slice(0, 7)} defaultValue={currentMonth > startMonth ? currentMonth : startMonth} required />
        <Input aria-label="Novo valor" name="amount" type="number" step="0.01" min="0.01" placeholder={`Valor (${template.amount})`} />
        <Input aria-label="Novo dia de vencimento" name="dueDay" type="number" min={1} max={31} placeholder={`Dia (${template.due_day})`} />
        <Select aria-label="Nova categoria" name="categoryId" defaultValue="">
          <option value="">Manter categoria</option>
          {categories.filter((c) => c.kind === kind && c.active).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
        <Input aria-label="Nova descrição" name="description" placeholder="Manter descrição" />
        {scope === "FOLLOWING" && <Input aria-label="Encerrar em" name="endsAt" type="date" />}
      </div>
      <p className="text-xs text-foreground-muted">Lançamentos já liquidados (mesmo em parte) não são alterados.</p>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>Salvar</Button>
        {scope === "ONE" && (
          <Button type="button" variant="secondary" disabled={pending} onClick={(e) => save(e.currentTarget.form!, true)}>
            Pular este mês
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Fechar</Button>
      </div>
    </form>
  );
}
