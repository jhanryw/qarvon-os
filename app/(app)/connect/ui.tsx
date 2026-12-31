import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

export type Search = Promise<Record<string, string | undefined>>;

export function Flash({ params }: { params: Record<string, string | undefined> }) {
  if (params.erro) return <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">{params.erro}</p>;
  if (params.ok) return <p role="status" className="rounded-md bg-success-subtle px-3 py-2 text-sm text-success">{params.ok}</p>;
  return null;
}
export function Section({ title, hint, children, actions }: { title: string; hint?: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="text-base font-semibold text-foreground">{title}</h2>{hint && <p className="text-xs text-foreground-muted">{hint}</p>}</div>
        {actions}
      </div>
      {children}
    </Card>
  );
}
export const Field = ({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) => (
  <label className={`block text-xs font-medium text-foreground-secondary ${className}`}><span className="mb-1 block">{label}</span>{children}</label>
);
export function Hidden(values: Record<string, string>) {
  return <>{Object.entries(values).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</>;
}
export function Table({ head, rows, empty = "Nada por aqui ainda." }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-foreground-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-foreground-muted"><tr>{head.map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-border-subtle align-top">{r.map((c, j) => <td key={j} className="py-2 pr-4">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
const TONE = { good: "bg-success-subtle text-success", warn: "bg-warning-subtle text-warning", bad: "bg-danger-subtle text-danger", off: "bg-background-subtle text-foreground-secondary" };
const LABELS: Record<string, [string, keyof typeof TONE]> = {
  CONNECTED: ["Conectada", "good"], PENDING: ["Pendente", "warn"], ERROR: ["Com erro", "bad"], REVOKED: ["Token revogado", "bad"], DISCONNECTED: ["Desconectada", "off"],
  ACTIVE: ["Ativo", "good"], PENDING_REGISTRATION: ["Falta registrar", "warn"],
  DRAFT: ["Rascunho", "off"], SCHEDULED: ["Programada", "warn"], PROCESSING: ["Em processamento", "good"], PAUSED: ["Pausada", "warn"], COMPLETED: ["Concluída", "good"], CANCELLED: ["Cancelada", "off"], FAILED: ["Falha", "bad"],
  APPROVED: ["Aprovado", "good"], REJECTED: ["Rejeitado", "bad"], DISABLED: ["Desativado", "bad"], DELETED: ["Excluído", "off"], FLAGGED: ["Sinalizado", "warn"],
  QUEUED: ["Na fila", "off"], SENDING: ["Enviando", "off"], ACCEPTED: ["Aceita", "good"], SENT: ["Enviada", "good"], DELIVERED: ["Entregue", "good"], READ: ["Lida", "good"], UNKNOWN: ["Incerta", "warn"], RECEIVED: ["Recebida", "off"],
  SUCCESS: ["Sucesso", "good"], PARTIAL: ["Parcial", "warn"], PENDING_HOMOLOGATION: ["Pendente de homologação", "warn"],
};
export function Badge({ value }: { value: string }) {
  const [label, tone] = LABELS[value] ?? [value, "off"];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONE[tone]}`}>{label}</span>;
}
export const when = (iso: string | null | undefined, timeZone: string) =>
  iso ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone }).format(new Date(iso)) : "—";
