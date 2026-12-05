"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  listLeadActivitiesAction,
  createLeadActivityAction,
} from "@/lib/leads/activities-actions";
import type { LeadActivity, LeadActivityType } from "@/lib/leads/activities";

const TYPE_LABELS: Record<LeadActivityType, string> = {
  CALL: "Ligação",
  WHATSAPP: "WhatsApp",
  MEETING: "Reunião",
  NOTE: "Anotação",
  EMAIL: "E-mail",
  FOLLOW_UP: "Follow-up",
  PROPOSAL: "Proposta",
};

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR");
}

// Histórico de interações do lead (Fase 4, item 5) — imutável (sem editar/
// excluir, igual lead_stage_history): uma correção se registra como uma
// nova entrada.
export function LeadActivitiesPanel({ leadId }: { leadId: string }) {
  const [activities, setActivities] = useState<LeadActivity[] | null>(null);
  const [type, setType] = useState<LeadActivityType>("NOTE");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Carga inicial via useEffect: chamar startTransition (dentro de reload())
  // durante o corpo do render lança "Cannot call startTransition while
  // rendering" — diferente de um setState simples, que o React permite
  // nesse ponto, uma transição assíncrona não pode ser disparada ali. Isso
  // travava o carregamento do drawer de edição de lead por completo
  // (encontrado ao validar o novo ProposalsPanel, que usava o mesmo
  // padrão).
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId]);

  function reload() {
    startTransition(async () => {
      const result = await listLeadActivitiesAction(leadId);
      if (result.status === "success") {
        setActivities(result.activities ?? []);
      } else {
        setError(result.message ?? "Falha ao carregar histórico.");
      }
    });
  }

  function handleAdd() {
    if (!note.trim()) return;
    setError(null);
    startTransition(async () => {
      const result = await createLeadActivityAction({ leadId, type, note: note.trim() });
      if (result.status === "success") {
        setNote("");
        reload();
      } else {
        setError(result.message ?? "Falha ao registrar interação.");
      }
    });
  }

  return (
    <div className="mt-6 border-t border-neutral-200 pt-4">
      <h3 className="mb-2 text-sm font-semibold text-neutral-900">Histórico de interações</h3>

      {error && (
        <p role="alert" className="mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mb-3 flex gap-2">
        <Select value={type} onChange={(event) => setType(event.target.value as LeadActivityType)}>
          {Object.entries(TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <Textarea
        rows={2}
        placeholder="Anotação sobre esta interação..."
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="mt-2 flex justify-end">
        <Button type="button" onClick={handleAdd} disabled={isPending || !note.trim()}>
          Registrar
        </Button>
      </div>

      <ul className="mt-4 space-y-3">
        {activities === null && <li className="text-xs text-neutral-400">Carregando...</li>}
        {activities?.length === 0 && (
          <li className="text-xs text-neutral-400">Nenhuma interação registrada ainda.</li>
        )}
        {activities?.map((activity) => (
          <li key={activity.id} className="rounded-md border border-neutral-200 p-2">
            <div className="flex items-center justify-between text-xs text-neutral-500">
              <span className="font-medium text-neutral-700">{TYPE_LABELS[activity.type]}</span>
              <span>{formatDateTime(activity.occurred_at)}</span>
            </div>
            {activity.note && <p className="mt-1 text-sm text-neutral-700">{activity.note}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
