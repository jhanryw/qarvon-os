"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  listClientAlignmentMeetingsAction,
  createClientAlignmentMeetingAction,
  setClientFollowUpFrequencyAction,
  type ListClientAlignmentMeetingsResult,
} from "@/lib/clients/actions";

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString("pt-BR");
}

// datetime-local espera hora local, não UTC.
function localNow(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const EMPTY_FORM = {
  occurredAt: localNow(),
  summary: "",
  feedback: "",
  requests: "",
  decisions: "",
  nextSteps: "",
  pendingItems: "",
};

// Relacionamento (Fase 8 — Central do cliente): histórico de reuniões de
// alinhamento + frequência de acompanhamento configurável, com alerta de
// atraso. Nunca um health score nem previsão de churn por IA — só o fato
// (data da última reunião vs. frequência configurada).
export function ClientRelationshipPanel({
  clientId,
  initialFollowUpFrequencyDays,
}: {
  clientId: string;
  initialFollowUpFrequencyDays: number | null;
}) {
  const [frequencyDays, setFrequencyDays] = useState<number | null>(initialFollowUpFrequencyDays);
  const [frequencyInput, setFrequencyInput] = useState(
    initialFollowUpFrequencyDays === null ? "" : String(initialFollowUpFrequencyDays),
  );
  const [data, setData] = useState<ListClientAlignmentMeetingsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);

  async function reload() {
    const result = await listClientAlignmentMeetingsAction(clientId, frequencyDays);
    setData(result);
  }

  useEffect(() => {
    void listClientAlignmentMeetingsAction(clientId, frequencyDays).then((result) => setData(result));
  }, [clientId, frequencyDays]);

  async function handleSaveFrequency() {
    setError(null);
    setMessage(null);
    const parsed = frequencyInput.trim() === "" ? null : Number(frequencyInput);
    const result = await setClientFollowUpFrequencyAction({ clientId, followUpFrequencyDays: parsed });
    if (result.status === "success") {
      setFrequencyDays(parsed);
      setMessage("Frequência de acompanhamento salva.");
    } else {
      setError(result.message ?? "Falha ao salvar frequência.");
    }
  }

  async function handleCreateMeeting() {
    setError(null);
    setMessage(null);
    setIsSaving(true);
    const result = await createClientAlignmentMeetingAction({
      clientId,
      occurredAt: new Date(form.occurredAt).toISOString(),
      summary: form.summary || null,
      feedback: form.feedback || null,
      requests: form.requests || null,
      decisions: form.decisions || null,
      nextSteps: form.nextSteps || null,
      pendingItems: form.pendingItems || null,
    });
    setIsSaving(false);
    if (result.status === "success") {
      setMessage("Reunião de alinhamento registrada.");
      setForm({ ...EMPTY_FORM, occurredAt: localNow() });
      setShowForm(false);
      await reload();
    } else {
      setError(result.message ?? "Falha ao registrar reunião.");
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="mb-3 text-sm font-semibold text-foreground">Frequência de acompanhamento</h2>
        <div className="flex items-end gap-2">
          <div>
            <label className="mb-1 block text-xs text-foreground-muted">Dias entre reuniões</label>
            <Input
              inputMode="numeric"
              value={frequencyInput}
              onChange={(e) => setFrequencyInput(e.target.value)}
              placeholder="ex.: 30"
              className="w-32"
            />
          </div>
          <Button type="button" variant="secondary" onClick={handleSaveFrequency}>
            Salvar
          </Button>
        </div>
        {data?.followUp && (
          <p className={`mt-3 text-sm ${data.followUp.isOverdue ? "text-amber-700" : "text-foreground-muted"}`}>
            {data.followUp.frequencyDays === null
              ? "Frequência não configurada — sem alerta de atraso."
              : data.followUp.lastMeetingAt === null
                ? "Nenhuma reunião de alinhamento registrada ainda — acompanhamento considerado atrasado."
                : data.followUp.isOverdue
                  ? `Acompanhamento atrasado — última reunião em ${formatDateTime(data.followUp.lastMeetingAt)}.`
                  : `Em dia — última reunião em ${formatDateTime(data.followUp.lastMeetingAt)}.`}
          </p>
        )}
      </Card>

      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>}

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Reuniões de alinhamento</h2>
          <Button type="button" variant="secondary" onClick={() => setShowForm((v) => !v)}>
            {showForm ? "Cancelar" : "Registrar reunião"}
          </Button>
        </div>

        {showForm && (
          <div className="mb-4 space-y-3 rounded-md border border-neutral-200 p-3">
            <div>
              <label className="mb-1 block text-xs text-foreground-muted">Data e hora</label>
              <Input
                type="datetime-local"
                value={form.occurredAt}
                onChange={(e) => setForm((f) => ({ ...f, occurredAt: e.target.value }))}
              />
            </div>
            <Field label="Resumo" value={form.summary} onChange={(v) => setForm((f) => ({ ...f, summary: v }))} />
            <Field label="Feedback" value={form.feedback} onChange={(v) => setForm((f) => ({ ...f, feedback: v }))} />
            <Field label="Solicitações" value={form.requests} onChange={(v) => setForm((f) => ({ ...f, requests: v }))} />
            <Field label="Decisões" value={form.decisions} onChange={(v) => setForm((f) => ({ ...f, decisions: v }))} />
            <Field label="Próximos passos" value={form.nextSteps} onChange={(v) => setForm((f) => ({ ...f, nextSteps: v }))} />
            <Field label="Pendências" value={form.pendingItems} onChange={(v) => setForm((f) => ({ ...f, pendingItems: v }))} />
            <div className="flex justify-end">
              <Button type="button" onClick={handleCreateMeeting} disabled={isSaving}>
                Salvar reunião
              </Button>
            </div>
          </div>
        )}

        {!data?.meetings || data.meetings.length === 0 ? (
          <p className="text-sm text-foreground-secondary">Nenhuma reunião de alinhamento registrada ainda.</p>
        ) : (
          <ul className="space-y-4">
            {data.meetings.map((meeting) => (
              <li key={meeting.id} className="border-b border-border-subtle pb-3 text-sm last:border-0 last:pb-0">
                <p className="mb-1 font-medium text-foreground">{formatDateTime(meeting.occurredAt)}</p>
                {meeting.summary && <p className="text-foreground-secondary">{meeting.summary}</p>}
                {meeting.feedback && <p className="text-foreground-muted">Feedback: {meeting.feedback}</p>}
                {meeting.requests && <p className="text-foreground-muted">Solicitações: {meeting.requests}</p>}
                {meeting.decisions && <p className="text-foreground-muted">Decisões: {meeting.decisions}</p>}
                {meeting.nextSteps && <p className="text-foreground-muted">Próximos passos: {meeting.nextSteps}</p>}
                {meeting.pendingItems && <p className="text-foreground-muted">Pendências: {meeting.pendingItems}</p>}
                {meeting.responsibleName && (
                  <p className="text-xs text-foreground-muted">Responsável: {meeting.responsibleName}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="mb-1 block text-xs text-foreground-muted">{label}</label>
      <Textarea value={value} onChange={(e) => onChange(e.target.value)} rows={2} />
    </div>
  );
}
