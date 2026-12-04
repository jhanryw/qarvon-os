"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createOptimizationLogAction,
  updateOptimizationLogNotesAction,
} from "@/app/(app)/trafego-pago/[clientId]/actions";
import type { OptimizationLog } from "@/lib/meta-marketing/queries";

interface OptimizationLogSectionProps {
  clientId: string;
  campaigns: { id: string; name: string }[];
  logs: OptimizationLog[];
}

function formatDate(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

// Histórico manual de otimizações (docs/specs/03-meta-marketing.md §8,
// segunda metade) — nunca altera campanhas de verdade, só registra o que
// um humano já fez diretamente no Meta Ads Manager. Sem exibir "quem
// registrou" (exigiria juntar com profiles, não implementado nesta
// sessão — pendência registrada em docs/PROGRESS.md, não aproximado).
export function OptimizationLogSection({ clientId, campaigns, logs }: OptimizationLogSectionProps) {
  const router = useRouter();
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);

    setMessage(null);
    startTransition(async () => {
      const result = await createOptimizationLogAction({
        clientId,
        campaignId: formData.get("campaignId") || null,
        occurredAt: String(formData.get("occurredAt") ?? ""),
        changeDescription: String(formData.get("changeDescription") ?? ""),
        reason: formData.get("reason") || null,
        expectedResult: formData.get("expectedResult") || null,
      });
      if (result.success) {
        setMessage({ kind: "success", text: "Otimização registrada." });
        form.reset();
        setShowForm(false);
        router.refresh();
      } else {
        setMessage({ kind: "error", text: result.message ?? "Falha ao registrar otimização." });
      }
    });
  }

  function handleSaveNotes(logId: string) {
    const notes = editingNotes[logId] ?? "";
    setMessage(null);
    startTransition(async () => {
      const result = await updateOptimizationLogNotesAction({ optimizationLogId: logId, notes });
      if (result.success) {
        setMessage({ kind: "success", text: "Observações atualizadas." });
        router.refresh();
      } else {
        setMessage({ kind: "error", text: result.message ?? "Falha ao salvar observações." });
      }
    });
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Histórico de otimizações</h2>
        <Button type="button" variant="secondary" onClick={() => setShowForm((current) => !current)}>
          {showForm ? "Cancelar" : "Registrar otimização"}
        </Button>
      </div>

      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={`mb-4 rounded-md px-3 py-2 text-sm ${
            message.kind === "error" ? "bg-danger-subtle text-danger" : "bg-success-subtle text-success"
          }`}
        >
          {message.text}
        </p>
      )}

      {showForm && (
        <form onSubmit={handleCreate} className="mb-6 space-y-3 rounded-md border border-border-subtle p-3">
          <div className="flex flex-wrap gap-3">
            <div>
              <Label htmlFor="optimization-occurred-at">Data</Label>
              <Input id="optimization-occurred-at" name="occurredAt" type="date" required />
            </div>
            <div>
              <Label htmlFor="optimization-campaign">Campanha (opcional)</Label>
              <Select id="optimization-campaign" name="campaignId" className="w-56">
                <option value="">Nível conta</option>
                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="optimization-description">O que foi alterado</Label>
            <Textarea id="optimization-description" name="changeDescription" rows={2} required />
          </div>
          <div>
            <Label htmlFor="optimization-reason">Motivo (opcional)</Label>
            <Textarea id="optimization-reason" name="reason" rows={2} />
          </div>
          <div>
            <Label htmlFor="optimization-expected">Resultado esperado (opcional)</Label>
            <Textarea id="optimization-expected" name="expectedResult" rows={2} />
          </div>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Salvando..." : "Salvar"}
          </Button>
        </form>
      )}

      {logs.length === 0 ? (
        <p className="text-sm text-foreground-secondary">Nenhuma otimização registrada ainda.</p>
      ) : (
        <ul className="space-y-3">
          {logs.map((log) => (
            <li key={log.id} className="rounded-md border border-border-subtle p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-foreground-muted">
                {formatDate(log.occurred_at)}
              </p>
              <p className="mt-1 text-sm text-foreground">{log.change_description}</p>
              {log.reason && <p className="mt-1 text-sm text-foreground-secondary">Motivo: {log.reason}</p>}
              {log.expected_result && (
                <p className="mt-1 text-sm text-foreground-secondary">Resultado esperado: {log.expected_result}</p>
              )}
              <div className="mt-2 flex items-end gap-2">
                <div className="flex-1">
                  <Label htmlFor={`notes-${log.id}`}>Observações posteriores</Label>
                  <Textarea
                    id={`notes-${log.id}`}
                    rows={2}
                    value={editingNotes[log.id] ?? log.notes ?? ""}
                    onChange={(event) => setEditingNotes((current) => ({ ...current, [log.id]: event.target.value }))}
                  />
                </div>
                <Button type="button" variant="ghost" onClick={() => handleSaveNotes(log.id)} disabled={isPending}>
                  Salvar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
