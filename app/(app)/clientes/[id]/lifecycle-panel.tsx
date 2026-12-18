"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { cancelFutureReceivablesAction, deleteClientPermanentlyAction, getClientImpactAction, setClientLifecycleAction } from "@/lib/clients/lifecycle-actions";
import type { DeletionImpact } from "@/lib/clients/lifecycle";

type Mode = "CLOSE" | "REOPEN" | "ARCHIVE" | "RESTORE" | "DELETE";
const TITLE: Record<Mode, string> = {
  CLOSE: "Encerrar relacionamento", REOPEN: "Reabrir relacionamento", ARCHIVE: "Arquivar cliente",
  RESTORE: "Restaurar cliente", DELETE: "Excluir definitivamente",
};
const HELP: Record<Mode, string> = {
  CLOSE: "Marca o cliente como encerrado. O histórico (contratos, financeiro, LTV) é preservado e conta no churn e na permanência.",
  REOPEN: "Volta o cliente para ativo e remove a data de encerramento.",
  ARCHIVE: "Oculta da lista padrão. Nada é apagado; o churn e o LTV continuam contando.",
  RESTORE: "Volta a aparecer na lista de clientes.",
  DELETE: "Somente para cadastro indevido, sem dependências. Não pode ser desfeito; só o registro de auditoria permanece.",
};

export function LifecyclePanel({ clientId, status, archived }: { clientId: string; status: string; archived: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode | null>(null);
  const [impact, setImpact] = useState<DeletionImpact[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const blocked = impact?.filter((i) => i.blocks) ?? [];

  function open(m: Mode) {
    setMode(m); setError(null); setImpact(null);
    if (m === "DELETE") start(async () => {
      const r = await getClientImpactAction(clientId);
      if (r.status === "error") setError(r.message ?? "Falha ao verificar as dependências.");
      else setImpact(r.impact ?? []);
    });
  }

  function submit(data: FormData) {
    if (!mode) return;
    const reason = data.get("reason");
    start(async () => {
      const r = mode === "DELETE"
        ? await deleteClientPermanentlyAction({ clientId, reason })
        : await setClientLifecycleAction({ clientId, action: mode, reason, endedAt: data.get("endedAt") ?? "" });
      if (r.status === "success" && mode === "CLOSE" && data.get("cancelFuture") === "on") {
        const when = String(data.get("endedAt") || "") || new Date().toISOString().slice(0, 10);
        const c = await cancelFutureReceivablesAction({ clientId, after: when });
        if (c.status === "error") { setError(`Relacionamento encerrado, mas não foi possível cancelar as cobranças futuras: ${c.message ?? ""}`); return; }
      }
      if (r.status === "success") { setMode(null); router.push(mode === "DELETE" ? "/clientes" : `/clientes/${clientId}`); router.refresh(); }
      else setError(r.message ?? "Não foi possível concluir a operação.");
    });
  }

  return (
    <>
      {status !== "CHURNED" && <Button variant="secondary" onClick={() => open("CLOSE")}>Encerrar</Button>}
      {status === "CHURNED" && !archived && <Button variant="secondary" onClick={() => open("REOPEN")}>Reabrir</Button>}
      {!archived && status !== "ACTIVE" && <Button variant="secondary" onClick={() => open("ARCHIVE")}>Arquivar</Button>}
      {archived && <Button variant="secondary" onClick={() => open("RESTORE")}>Restaurar</Button>}
      <Button variant="danger" onClick={() => open("DELETE")}>Excluir</Button>
      <Sheet open={mode !== null} onClose={() => setMode(null)} title={mode ? TITLE[mode] : ""}>
        {mode && (
          <form className="space-y-3" action={submit}>
            {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <p className="text-sm text-foreground">{HELP[mode]}</p>
            {mode === "DELETE" && impact && (
              impact.length === 0
                ? <p className="text-sm text-foreground-muted">Nenhuma dependência encontrada.</p>
                : <ul className="list-disc pl-5 text-sm text-foreground">
                    {impact.map((i) => <li key={i.reason}>{i.reason}: {i.count}{i.blocks ? " (bloqueia)" : " (removido junto)"}</li>)}
                  </ul>
            )}
            {mode === "DELETE" && blocked.length > 0 && (
              <p className="text-sm text-red-700">Há registros a preservar. Encerre e arquive em vez de excluir.</p>
            )}
            {mode === "CLOSE" && (
              <label className="block text-sm">Data do encerramento (opcional, padrão hoje)
                <Input name="endedAt" type="date" />
              </label>
            )}
            {mode === "CLOSE" && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="cancelFuture" className="mt-1" />
                Cancelar também as cobranças em aberto, sem nenhum pagamento, com vencimento após a data de encerramento (cobranças já pagas ou parcialmente pagas não são tocadas).
              </label>
            )}
            <label className="block text-sm">Motivo (obrigatório)
              <Input name="reason" required minLength={3} maxLength={500} />
            </label>
            <Button type="submit" disabled={pending || (mode === "DELETE" && (impact === null || blocked.length > 0))}>Confirmar</Button>
          </form>
        )}
      </Sheet>
    </>
  );
}
