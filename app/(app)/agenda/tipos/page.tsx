import { requirePageAccess } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { listOrganizationProfiles } from "@/lib/profiles/queries";
import { listGoogleCalendarConnections } from "@/lib/scheduling/queries";
import { publicFormsHost } from "@/lib/public-forms/host-routing";
import { AgendaNav } from "../agenda-nav";
import { BookingTypeManager, type TypeRow } from "./booking-type-manager";

export const dynamic = "force-dynamic";

export default async function BookingTypesPage() {
  await requirePageAccess("booking.manage");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
  const db = (await createClient()) as any;
  const [{ data: types }, { data: exceptions }, profiles, connections] = await Promise.all([
    db.from("booking_types").select("*").order("created_at"),
    db.from("booking_type_exceptions").select("booking_type_id, kind, on_date, start_time, end_time, note").order("on_date"),
    listOrganizationProfiles({ includeInactive: false }),
    listGoogleCalendarConnections(),
  ]);
  const rows: TypeRow[] = ((types ?? []) as TypeRow[]).map((t) => ({ ...t, exceptions: ((exceptions ?? []) as Array<TypeRow["exceptions"][number] & { booking_type_id: string }>).filter((e) => e.booking_type_id === t.id) }));
  const connected = new Set(connections.filter((c) => !c.revoked_at).map((c) => c.profile_id));
  return (
    <div>
      <AgendaNav active="tipos" canManage />
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-neutral-900">Tipos de agendamento</h1>
        <p className="text-sm text-neutral-500">Links públicos de agendamento ligados à Agenda do OS e ao Google Calendar do responsável. Use-os como destino pós-submissão nos formulários ou como link independente.</p>
      </div>
      <BookingTypeManager types={rows} profiles={profiles.map((p) => ({ id: p.id, name: p.name, googleConnected: connected.has(p.id) }))} publicHost={publicFormsHost()} />
    </div>
  );
}
