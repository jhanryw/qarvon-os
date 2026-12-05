"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { closeLeadWonAction, findClientNameMatchesAction } from "@/lib/pipeline/actions";
import type { PipelineBoardCard } from "@/lib/pipeline/queries";
import type { Client, ServiceType } from "@/lib/clients/queries";

export interface CloseWonValues {
  mrr: number | null;
  tcv: number | null;
  note: string | null;
}

interface CloseWonModalProps {
  card: PipelineBoardCard | null;
  targetStageId: string | null;
  serviceTypes: ServiceType[];
  onClose: () => void;
  onConfirmed: (values: CloseWonValues) => void;
  onFailed: (message: string) => void;
}

// Arrastar para Ganho NUNCA move silenciosamente — este modal é obrigatório
// (ver pipeline-board.tsx: o drop em uma coluna WON abre o modal em vez de
// mover direto) porque MRR/TCV são dados reais do negócio, não podem ficar
// vazios.
export function CloseWonModal({
  card,
  targetStageId,
  serviceTypes,
  onClose,
  onConfirmed,
  onFailed,
}: CloseWonModalProps) {
  const [mrr, setMrr] = useState("");
  const [tcv, setTcv] = useState("");
  const [note, setNote] = useState("");
  const [selectedServiceTypeIds, setSelectedServiceTypeIds] = useState<string[]>([]);
  const [candidateClients, setCandidateClients] = useState<Client[]>([]);
  const [chosenClientId, setChosenClientId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Ajuste de estado durante o render (mesmo padrão de production-board.tsx)
  // em vez de useEffect: ao abrir para um card novo, busca clientes com
  // nome parecido como SUGESTÃO — nunca unifica sozinho (close_lead_won só
  // reaproveita cliente por WhatsApp exato; nome é só o humano decidindo).
  const [matchedForCardId, setMatchedForCardId] = useState<string | null>(null);
  if (card && card.id !== matchedForCardId) {
    setMatchedForCardId(card.id);
    setCandidateClients([]);
    setChosenClientId(null);
    const searchTerm = card.company || card.name;
    void findClientNameMatchesAction(searchTerm).then((result) => {
      if ("clients" in result) setCandidateClients(result.clients);
    });
  }

  function reset() {
    setMrr("");
    setTcv("");
    setNote("");
    setSelectedServiceTypeIds([]);
    setChosenClientId(null);
    setCandidateClients([]);
    setMatchedForCardId(null);
    setError(null);
  }

  function toggleServiceType(id: string) {
    setSelectedServiceTypeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function handleClose() {
    reset();
    onClose();
  }

  function parseMoney(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const value = Number(trimmed.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(value) ? value : NaN;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!card || !targetStageId) return;

    const mrrValue = parseMoney(mrr);
    const tcvValue = parseMoney(tcv);

    if (Number.isNaN(mrrValue) || Number.isNaN(tcvValue)) {
      setError("MRR e TCV precisam ser números válidos.");
      return;
    }
    if (mrrValue == null && tcvValue == null) {
      setError("Informe pelo menos o MRR ou o TCV.");
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await closeLeadWonAction({
        leadId: card.id,
        targetStageId,
        mrr: mrrValue,
        tcv: tcvValue,
        note: note.trim() || null,
        serviceTypeIds: selectedServiceTypeIds.length > 0 ? selectedServiceTypeIds : null,
        clientId: chosenClientId,
      });

      if (result.success) {
        onConfirmed({ mrr: mrrValue, tcv: tcvValue, note: note.trim() || null });
        reset();
      } else {
        handleClose();
        onFailed(result.message ?? "Falha ao fechar negócio.");
      }
    });
  }

  return (
    <Sheet open={card !== null} onClose={handleClose} title="Fechar negócio como Ganho">
      {card && (
        <form onSubmit={handleSubmit}>
          <p className="mb-4 text-sm text-neutral-600">
            Cliente: <span className="font-medium text-neutral-900">{card.name}</span>
            {card.company ? ` — ${card.company}` : ""}
          </p>

          {error && (
            <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          {candidateClients.length > 0 && (
            <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3">
              <p className="mb-2 text-sm font-medium text-amber-900">
                Encontramos cliente(s) com nome parecido. Este lead já é um deles?
              </p>
              <div className="space-y-1">
                <label className="flex items-center gap-2 text-sm text-neutral-700">
                  <input
                    type="radio"
                    name="close-won-client-choice"
                    checked={chosenClientId === null}
                    onChange={() => setChosenClientId(null)}
                  />
                  Não — criar cliente novo
                </label>
                {candidateClients.map((client) => (
                  <label key={client.id} className="flex items-center gap-2 text-sm text-neutral-700">
                    <input
                      type="radio"
                      name="close-won-client-choice"
                      checked={chosenClientId === client.id}
                      onChange={() => setChosenClientId(client.id)}
                    />
                    Usar cliente existente: {client.trade_name}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="mb-4">
            <Label htmlFor="close-won-mrr">MRR (recorrência mensal)</Label>
            <Input
              id="close-won-mrr"
              inputMode="decimal"
              placeholder="Ex.: 2500"
              value={mrr}
              onChange={(event) => setMrr(event.target.value)}
              autoFocus
            />
          </div>

          <div className="mb-4">
            <Label htmlFor="close-won-tcv">TCV (valor total do contrato)</Label>
            <Input
              id="close-won-tcv"
              inputMode="decimal"
              placeholder="Ex.: 15000"
              value={tcv}
              onChange={(event) => setTcv(event.target.value)}
            />
          </div>

          {serviceTypes.length > 0 && (
            <div className="mb-4">
              <Label>Serviços contratados</Label>
              <div className="mt-1 space-y-1">
                {serviceTypes.map((serviceType) => (
                  <label key={serviceType.id} className="flex items-center gap-2 text-sm text-neutral-700">
                    <input
                      type="checkbox"
                      checked={selectedServiceTypeIds.includes(serviceType.id)}
                      onChange={() => toggleServiceType(serviceType.id)}
                    />
                    {serviceType.name}
                  </label>
                ))}
              </div>
              <p className="mt-1 text-xs text-neutral-400">
                Configura a área operacional do cliente conforme os serviços selecionados.
              </p>
            </div>
          )}

          <div className="mb-4">
            <Label htmlFor="close-won-note">Observação (opcional)</Label>
            <Textarea
              id="close-won-note"
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          <div className="sticky bottom-0 mt-4 flex gap-2 border-t border-neutral-200 bg-white pt-4 pb-1">
            <Button type="submit" disabled={isPending} className="flex-1">
              {isPending ? "Salvando..." : "Confirmar Ganho"}
            </Button>
            <Button type="button" variant="secondary" onClick={handleClose} disabled={isPending}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
