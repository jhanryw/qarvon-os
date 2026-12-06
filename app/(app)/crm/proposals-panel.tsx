"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  listProposalsByLeadAction,
  listServiceTypesForProposalAction,
  createProposalAction,
  updateProposalAction,
  updateProposalStatusAction,
  deleteProposalAction,
} from "@/lib/proposals/actions";
import type { ProposalWithItems, ProposalStatus } from "@/lib/proposals/queries";
import type { ServiceType } from "@/lib/clients/queries";

const STATUS_LABEL: Record<ProposalStatus, string> = {
  DRAFT: "Rascunho",
  SENT: "Enviada",
  ACCEPTED: "Aceita",
  REJECTED: "Rejeitada",
};

const STATUS_TONE: Record<ProposalStatus, string> = {
  DRAFT: "bg-neutral-100 text-neutral-600",
  SENT: "bg-amber-100 text-amber-700",
  ACCEPTED: "bg-green-100 text-green-700",
  REJECTED: "bg-red-100 text-red-700",
};

function formatMoney(value: string): string {
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

interface DraftItem {
  serviceTypeId: string;
  description: string;
  amount: string;
}

function emptyItem(): DraftItem {
  return { serviceTypeId: "", description: "", amount: "" };
}

// Propostas comerciais do lead (Fase 4, item 7) — mesmo lugar do histórico
// de interações, dentro do drawer de edição (histórico comercial
// consolidado num único lugar, sem página própria de lead).
export function ProposalsPanel({ leadId }: { leadId: string }) {
  const [proposals, setProposals] = useState<ProposalWithItems[] | null>(null);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState<DraftItem[]>([emptyItem()]);
  const [error, setError] = useState<string | null>(null);
  const [deletingProposalId, setDeletingProposalId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Carga inicial via useEffect (não durante o render): chamar
  // startTransition no corpo do render lança "Cannot call startTransition
  // while rendering" — diferente de um setState simples, que o React
  // permite nesse ponto (mesmo padrão usado em production-board.tsx), uma
  // transição/efeito assíncrono não pode ser disparado ali.
  useEffect(() => {
    let cancelled = false;

    void listProposalsByLeadAction(leadId).then((result) => {
      if (cancelled) return;
      if (result.status === "success") {
        setProposals(result.proposals ?? []);
      } else {
        setError(result.message ?? "Falha ao carregar propostas.");
      }
    });
    void listServiceTypesForProposalAction().then((result) => {
      if (cancelled) return;
      if (result.status === "success") setServiceTypes(result.serviceTypes ?? []);
    });

    return () => {
      cancelled = true;
    };
  }, [leadId]);

  function reload() {
    startTransition(async () => {
      const result = await listProposalsByLeadAction(leadId);
      if (result.status === "success") {
        setProposals(result.proposals ?? []);
      } else {
        setError(result.message ?? "Falha ao carregar propostas.");
      }
    });
  }

  function resetDraft() {
    setTitle("");
    setNote("");
    setItems([emptyItem()]);
    setIsCreating(false);
    setEditingProposalId(null);
  }

  function startEdit(proposal: ProposalWithItems) {
    setError(null);
    setIsCreating(false);
    setEditingProposalId(proposal.id);
    setTitle(proposal.title);
    setNote(proposal.note ?? "");
    setItems(
      proposal.items.map((item) => ({
        serviceTypeId: item.service_type_id,
        description: item.description ?? "",
        amount: String(item.amount),
      })),
    );
  }

  function updateItem(index: number, patch: Partial<DraftItem>) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function handleSave() {
    setError(null);
    const parsedItems = items
      .filter((item) => item.serviceTypeId)
      .map((item) => ({
        serviceTypeId: item.serviceTypeId,
        description: item.description.trim() || null,
        amount: Number(item.amount.replace(",", ".")) || 0,
      }));

    if (!title.trim() || parsedItems.length === 0) {
      setError("Informe um título e pelo menos um serviço válido.");
      return;
    }

    startTransition(async () => {
      const result = editingProposalId
        ? await updateProposalAction({
            proposalId: editingProposalId,
            title: title.trim(),
            note: note.trim() || null,
            items: parsedItems,
          })
        : await createProposalAction({
            leadId,
            title: title.trim(),
            note: note.trim() || null,
            items: parsedItems,
          });
      if (result.status === "success") {
        resetDraft();
        reload();
      } else {
        setError(result.message ?? "Falha ao salvar proposta.");
      }
    });
  }

  function handleDelete() {
    if (!deletingProposalId) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteProposalAction(deletingProposalId);
      setDeletingProposalId(null);
      if (result.status === "success") {
        reload();
      } else {
        setError(result.message ?? "Falha ao excluir proposta.");
      }
    });
  }

  function handleStatusChange(proposalId: string, status: "SENT" | "ACCEPTED" | "REJECTED") {
    setError(null);
    startTransition(async () => {
      const result = await updateProposalStatusAction({ proposalId, status });
      if (result.status === "success") {
        reload();
      } else {
        setError(result.message ?? "Falha ao atualizar proposta.");
      }
    });
  }

  return (
    <div className="mt-6 border-t border-neutral-200 pt-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-neutral-900">Propostas comerciais</h3>
        {!isCreating && !editingProposalId && (
          <Button type="button" variant="secondary" onClick={() => setIsCreating(true)}>
            Nova proposta
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {(isCreating || editingProposalId) && (
        <div className="mb-4 rounded-md border border-neutral-200 p-3">
          <p className="mb-2 text-xs font-medium text-neutral-500">
            {editingProposalId ? "Editando proposta (rascunho)" : "Nova proposta"}
          </p>
          <Input
            placeholder="Título da proposta (ex.: Gestão de tráfego + Social)"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="mb-2"
          />

          <div className="space-y-2">
            {items.map((item, index) => (
              <div key={index} className="flex gap-2">
                <Select
                  value={item.serviceTypeId}
                  onChange={(event) => updateItem(index, { serviceTypeId: event.target.value })}
                  className="flex-1"
                >
                  <option value="">Selecione o serviço</option>
                  {serviceTypes.map((serviceType) => (
                    <option key={serviceType.id} value={serviceType.id}>
                      {serviceType.name}
                    </option>
                  ))}
                </Select>
                <Input
                  inputMode="decimal"
                  placeholder="Valor"
                  value={item.amount}
                  onChange={(event) => updateItem(index, { amount: event.target.value })}
                  className="w-28"
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setItems((prev) => [...prev, emptyItem()])}
            className="mt-2 text-xs text-neutral-500 underline underline-offset-2 hover:text-neutral-700"
          >
            + adicionar serviço
          </button>

          <Textarea
            rows={2}
            placeholder="Observação (opcional)"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="mt-2"
          />

          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={resetDraft} disabled={isPending}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleSave} disabled={isPending}>
              Salvar proposta
            </Button>
          </div>
        </div>
      )}

      <ul className="space-y-3">
        {proposals === null && <li className="text-xs text-neutral-400">Carregando...</li>}
        {proposals?.length === 0 && !isCreating && (
          <li className="text-xs text-neutral-400">Nenhuma proposta registrada ainda.</li>
        )}
        {proposals?.map((proposal) => (
          <li key={proposal.id} className="rounded-md border border-neutral-200 p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-neutral-900">{proposal.title}</span>
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_TONE[proposal.status]}`}>
                {STATUS_LABEL[proposal.status]}
              </span>
            </div>
            <p className="mt-1 text-xs text-neutral-500">Total: {formatMoney(proposal.total_value)}</p>
            <ul className="mt-1 text-xs text-neutral-600">
              {proposal.items.map((item) => (
                <li key={item.id}>
                  {serviceTypes.find((s) => s.id === item.service_type_id)?.name ?? "Serviço"} —{" "}
                  {formatMoney(item.amount)}
                </li>
              ))}
            </ul>
            {proposal.note && <p className="mt-1 text-xs text-neutral-500">{proposal.note}</p>}

            <div className="mt-2 flex gap-2">
              {proposal.status === "DRAFT" && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => startEdit(proposal)}
                    disabled={isPending}
                  >
                    Editar
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => handleStatusChange(proposal.id, "SENT")}
                    disabled={isPending}
                  >
                    Marcar como enviada
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => setDeletingProposalId(proposal.id)}
                    disabled={isPending}
                  >
                    Excluir
                  </Button>
                </>
              )}
              {proposal.status === "SENT" && (
                <>
                  <Button
                    type="button"
                    onClick={() => handleStatusChange(proposal.id, "ACCEPTED")}
                    disabled={isPending}
                  >
                    Aceita
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => handleStatusChange(proposal.id, "REJECTED")}
                    disabled={isPending}
                  >
                    Rejeitada
                  </Button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={deletingProposalId !== null}
        title="Excluir proposta"
        description="Tem certeza que deseja excluir este rascunho de proposta? Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        pending={isPending}
        onConfirm={handleDelete}
        onClose={() => setDeletingProposalId(null)}
      />
    </div>
  );
}
