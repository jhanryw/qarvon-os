"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { executeDeletionAction, previewDeletionAction } from "@/lib/deletion/actions";
import { communicationFailureMessage } from "@/lib/observability/stale-deploy";
import type { DeletionEntity, DeletionItem, DeletionPreview } from "@/lib/deletion/types";

// Toast leve, independente do componente que dispara: sobrevive à navegação/refresh que remove o botão.
export function showToast(text: string) {
  const el = document.createElement("div");
  el.setAttribute("role", "status");
  el.textContent = text;
  el.className = "fixed bottom-4 right-4 z-[60] max-w-sm rounded-md border border-border bg-surface px-4 py-3 text-sm text-foreground shadow-xl";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 5000);
}

const money = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Group({ title, items, tone }: { title: string; items: DeletionItem[]; tone: string }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-3">
      <p className={`text-xs font-semibold uppercase tracking-wide ${tone}`}>{title}</p>
      <ul className="mt-1 space-y-0.5 text-sm text-foreground">
        {items.map((i) => (
          <li key={i.key}>
            <span className="font-medium">{i.count}</span> × {i.label}
            {i.amount !== undefined && i.amount !== null ? <span className="text-foreground-secondary"> — {money(Number(i.amount))}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface Props {
  entity: DeletionEntity;
  id: string;
  /** texto do botão que abre a confirmação */
  label?: string;
  variant?: "danger" | "secondary" | "ghost";
  /** após excluir: navega para cá; sem isto, atualiza a página atual */
  redirectTo?: string;
  onDeleted?: () => void;
}

export function DeleteRecordButton({ entity, id, label = "Excluir", variant = "danger", redirectTo, onDeleted }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<DeletionPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [externalFailed, setExternalFailed] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  async function openDialog() {
    setOpen(true); setLoading(true); setError(null); setNotice(null); setExternalFailed(false); setPreview(null); setReason("");
    try {
      const r = await previewDeletionAction(entity, id);
      if (r.status === "success") setPreview(r.preview); else setError(r.message);
    } catch (e) {
      setError(communicationFailureMessage(e, "Não foi possível calcular o impacto da exclusão. Tente novamente."));
    }
    setLoading(false);
  }
  const close = () => { if (!pending) setOpen(false); };

  function confirm(acceptExternalFailure = false) {
    if (!preview) return;
    setError(null); setNotice(null);
    start(async () => {
      try {
        const r = await executeDeletionAction({ entity, id, fingerprint: preview.fingerprint, reason: reason || undefined, acceptExternalFailure });
        if (r.status === "success") {
          setOpen(false);
          showToast(r.mode === "CANCEL" ? "Lançamento estornado e cancelado com sucesso." : "Registro excluído com sucesso.");
          onDeleted?.();
          if (redirectTo) router.push(redirectTo); else router.refresh();
        } else if (r.status === "changed" && r.preview) {
          setPreview(r.preview); setNotice(r.message ?? "O impacto mudou. Revise e confirme novamente.");
        } else if (r.status === "external_failed") {
          setExternalFailed(true); setError(r.message ?? "Falha na integração externa.");
        } else setError(r.message ?? "Não foi possível excluir.");
      } catch (e) {
        setError(communicationFailureMessage(e, "Falha de comunicação com o servidor. Nada foi excluído; tente novamente."));
      }
    });
  }

  const hasDeps = preview ? [...preview.delete, ...preview.unlink, ...preview.preserve].some((i) => !["entry", "service", "amendment"].includes(i.key)) || preview.mode === "CANCEL" || preview.external.length > 0 : false;
  const cancelling = preview?.mode === "CANCEL";

  return (
    <>
      <Button type="button" variant={variant} onClick={openDialog}>{label}</Button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={close} aria-hidden="true" />
          <div role="alertdialog" aria-modal="true" aria-label="Confirmação de exclusão" className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-border bg-surface p-5 shadow-xl">
            {loading && <p className="text-sm text-foreground-secondary">Verificando registros vinculados…</p>}
            {!loading && !preview && error && <p className="text-sm text-danger">{error}</p>}
            {preview && (
              <>
                <h2 className="text-base font-semibold text-foreground">
                  {cancelling ? "Cancelar com estorno" : "Excluir"} “{preview.name ?? "registro"}”
                </h2>
                {preview.blocked ? (
                  <p className="mt-2 rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning">{preview.blocked}</p>
                ) : !hasDeps ? (
                  <p className="mt-2 text-sm text-foreground-secondary">Tem certeza que deseja excluir este registro? Ele não tem registros vinculados. Esta ação não pode ser desfeita.</p>
                ) : (
                  <>
                    <p className="mt-2 text-sm text-foreground-secondary">
                      {cancelling ? "Este lançamento não pode ser apagado do histórico contábil. Veja o que acontece ao confirmar:" : "Este registro tem itens vinculados. Ao confirmar, o sistema trata tudo automaticamente:"}
                    </p>
                    <Group title={cancelling ? "Será estornado/cancelado" : "Será excluído junto"} items={preview.delete} tone="text-danger" />
                    <Group title={cancelling ? "Efeito" : "Será mantido e desvinculado"} items={preview.unlink} tone="text-warning" />
                    <Group title="Será preservado" items={preview.preserve} tone="text-success" />
                    {preview.consequences.length > 0 && (
                      <div className="mt-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-foreground-secondary">Consequências</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-foreground">{preview.consequences.map((c) => <li key={c}>{c}</li>)}</ul>
                      </div>
                    )}
                    {preview.external.length > 0 && <p className="mt-3 text-sm text-foreground">O evento vinculado no Google Calendar também será cancelado.</p>}
                    <p className="mt-3 text-sm font-medium text-danger">Esta operação é irreversível.</p>
                  </>
                )}
                {!preview.blocked && (
                  <label className="mt-3 block text-xs text-foreground-secondary">
                    Motivo (opcional, fica na auditoria)
                    <input className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-foreground" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
                  </label>
                )}
              </>
            )}
            {notice && <p className="mt-3 rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning" role="status">{notice}</p>}
            {error && preview && <p className="mt-3 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close} disabled={pending}>Cancelar</Button>
              {externalFailed && <Button type="button" variant="secondary" disabled={pending} onClick={() => confirm(true)}>Excluir mesmo assim</Button>}
              {preview && !preview.blocked && (
                <Button type="button" variant="danger" disabled={pending || loading} onClick={() => confirm(false)}>
                  {pending ? "Excluindo…" : externalFailed ? "Tentar novamente" : cancelling ? "Confirmar cancelamento" : "Confirmar exclusão"}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
