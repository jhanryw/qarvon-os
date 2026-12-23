import Link from "next/link";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { AgendaNav } from "../agenda-nav";
import { RetrySyncButton } from "./retry-sync-button";

export const dynamic = "force-dynamic";
const SYNC_LABEL: Record<string, string> = { SYNCED: "Convite enviado pelo Google", PENDING: "Sincronização pendente", FAILED: "Falha de sincronização", NOT_REQUIRED: "—" };

interface Row {
  id: string; invitee_name: string; invitee_email: string; status: string; sync_status: string; sync_error: string | null; reschedule_count: number; created_at: string;
  lead_id: string; form_session_id: string | null; booking_types: { name: string } | null; appointments: { starts_at: string; meet_link: string | null } | null;
}

const COLUMNS = "id, invitee_name, invitee_email, status, sync_status, sync_error, reschedule_count, created_at, lead_id, form_session_id, booking_types(name), appointments(starts_at, meet_link)";

export default async function OnlineBookingsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { profile } = await requirePageAccess("booking.view");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
  const db = (await createClient()) as any;
  const { data, error } = await db.from("public_bookings")
    .select(COLUMNS)
    .order("created_at", { ascending: false }).limit(100);
  let rows = (data ?? []) as Row[];
  // destino do aviso de push: destaca a reserva, mesmo que ela não esteja entre as 100 mais recentes
  const { id } = await searchParams;
  const focus = id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  let missing = false;
  if (focus && !rows.some((r) => r.id === focus)) {
    const one = await db.from("public_bookings").select(COLUMNS).eq("id", focus).maybeSingle();
    if (one.data) rows = [one.data as Row, ...rows];
    else missing = true;
  }
  const label = (r: Row) => (r.status === "CANCELLED" ? "Cancelado" : r.reschedule_count > 0 ? "Reagendado" : "Confirmado");
  return (
    <div>
      <AgendaNav active="agendamentos" canManage={can(profile.role, "booking.manage")} />
      <h1 className="mb-1 text-xl font-semibold text-neutral-900">Agendamentos online</h1>
      <p className="mb-4 text-sm text-neutral-500">Reuniões marcadas pelos links públicos. “Compromisso no OS” e “convite enviado” são coisas diferentes: acompanhe o estado de cada um.</p>
      {missing && <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">Este agendamento não existe mais — ele pode ter sido excluído.</p>}
      {error && <p className="text-sm text-red-600">Não foi possível carregar os agendamentos.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-2">Convidado</th><th>Reunião</th><th>Quando</th><th>Situação</th><th>Convite (Google)</th><th>Origem</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} aria-current={r.id === focus || undefined} className={`border-b border-border align-top ${r.id === focus ? "bg-accent/10" : ""}`}>
                <td className="py-2"><div className="font-medium">{r.invitee_name}</div><div className="text-xs text-foreground-secondary">{r.invitee_email}</div></td>
                <td>{r.booking_types?.name ?? "—"}</td>
                <td>{r.appointments ? new Date(r.appointments.starts_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—"}</td>
                <td>{label(r)}</td>
                <td><span className={r.sync_status === "FAILED" ? "text-red-700" : ""}>{SYNC_LABEL[r.sync_status]}</span>{r.sync_error && <div className="max-w-xs truncate text-xs text-foreground-secondary" title={r.sync_error}>{r.sync_error}</div>}</td>
                <td className="text-xs">{r.form_session_id ? "Formulário" : "Link direto"} · <Link className="underline" href={`/crm?lead=${r.lead_id}`}>lead</Link></td>
                <td className="text-xs">{r.status === "CONFIRMED" && r.sync_status !== "SYNCED" && <RetrySyncButton bookingId={r.id} />}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="py-6 text-foreground-secondary">Nenhum agendamento online ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
