"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DeleteRecordButton } from "@/components/ui/delete-record-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { registerContractAmendmentAction } from "@/lib/contracts/actions";
import type { ContractAmendment } from "@/lib/contracts/amendments";

export interface AmendableService { id: string; label: string; amount: number; endsAt: string | null; inContract: boolean }

const KIND_LABEL: Record<ContractAmendment["kind"], string> = {
  AMOUNT_CHANGE: "Alteração de valor",
  SERVICE_END: "Encerramento de serviço",
  SERVICE_ADD: "Inclusão de serviço",
  TERM_EXTENSION: "Prorrogação de vigência",
};

function money(v: unknown): string {
  return typeof v === "number" || typeof v === "string" ? Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—";
}
function summarize(a: ContractAmendment): string {
  const o = a.old_value ?? {}; const n = a.new_value ?? {};
  if (a.kind === "AMOUNT_CHANGE") return `${money(o.amount)} → ${money(n.amount)}`;
  if (a.kind === "TERM_EXTENSION") return `término ${String(o.ends_at ?? "indeterminado")} → ${String(n.ends_at)}`;
  if (a.kind === "SERVICE_END") return `encerrado em ${String(n.ends_at)}`;
  return `valor ${money(n.amount)}`;
}

// Aditivos: cada alteração de contrato ativo vira um registro numerado; valores e vigências
// anteriores permanecem no histórico (nada é sobrescrito). Não gera nem cancela cobranças.
export function ContractAmendmentsPanel({ contractId, active, services, amendments }: { contractId: string; active: boolean; services: AmendableService[]; amendments: ContractAmendment[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ContractAmendment["kind"]>("AMOUNT_CHANGE");
  const [serviceId, setServiceId] = useState("");
  const [amount, setAmount] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [effectiveOn, setEffectiveOn] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const candidates = services.filter((s) => (kind === "SERVICE_ADD" ? !s.inContract && !s.endsAt : s.inContract && !s.endsAt));

  async function submit() {
    setPending(true); setError(null);
    const result = await registerContractAmendmentAction({
      contractId, kind, effectiveOn, description,
      clientServiceId: kind === "TERM_EXTENSION" ? null : serviceId || null,
      newAmount: kind === "AMOUNT_CHANGE" ? Number(amount.replace(",", ".")) : null,
      newEndsAt: kind === "TERM_EXTENSION" ? endsAt : null,
    });
    setPending(false);
    if (result.status === "error") { setError(result.message ?? "Erro ao registrar."); return; }
    setOpen(false); setDescription(""); setAmount(""); router.refresh();
  }

  return (
    <div className="mt-6">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Aditivos</h2>
        {active && <Button type="button" variant="secondary" onClick={() => setOpen((v) => !v)}>Novo aditivo</Button>}
      </div>
      {open && (
        <div className="mb-3 grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
          <label className="text-xs text-foreground-secondary">Tipo
            <Select value={kind} onChange={(e) => { setKind(e.target.value as ContractAmendment["kind"]); setServiceId(""); }}>
              {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </label>
          {kind !== "TERM_EXTENSION" && (
            <label className="text-xs text-foreground-secondary">Serviço
              <Select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                <option value="">Selecione…</option>
                {candidates.map((s) => <option key={s.id} value={s.id}>{s.label} — {money(s.amount)}</option>)}
              </Select>
            </label>
          )}
          {kind === "AMOUNT_CHANGE" && <label className="text-xs text-foreground-secondary">Novo valor (R$)<Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>}
          {kind === "TERM_EXTENSION" && <label className="text-xs text-foreground-secondary">Nova data de término<Input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></label>}
          <label className="text-xs text-foreground-secondary">Vigência a partir de<Input type="date" value={effectiveOn} onChange={(e) => setEffectiveOn(e.target.value)} /></label>
          <label className="text-xs text-foreground-secondary sm:col-span-2">Descrição do aditivo<Input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          {error && <p role="alert" className="text-xs text-red-600 sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2"><Button type="button" onClick={submit} disabled={pending}>{pending ? "Registrando…" : "Registrar aditivo"}</Button></div>
        </div>
      )}
      {amendments.length === 0 ? <p className="text-xs text-foreground-muted">Nenhum aditivo registrado.</p> : (
        <ul className="space-y-1">
          {amendments.map((a) => (
            <li key={a.id} className="rounded-md border border-neutral-200 p-2 text-xs">
              <span className="font-medium">Aditivo {a.number}</span> · {KIND_LABEL[a.kind]} · {summarize(a)} · vigência {a.effective_on}
              <div className="text-foreground-muted">{a.description}</div>
              <DeleteRecordButton entity="amendment" id={a.id} label="Excluir aditivo" variant="ghost" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
