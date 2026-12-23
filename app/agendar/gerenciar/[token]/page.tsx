import { getManageContext } from "@/lib/scheduling/booking-service";
import { BookingShell, bookingNotice } from "@/app/agendar/booking-shell";
import { ManageBooking } from "./manage-booking";

export const dynamic = "force-dynamic";

export default async function ManageBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ctx = /^[0-9a-f]{64}$/.test(token) ? await getManageContext(token).catch(() => null) : null;
  return (
    <BookingShell organizationName={ctx?.organization_name} logoUrl={ctx?.logo_url}>
      {!ctx ? (
        <p className={bookingNotice}>Este link não é válido.</p>
      ) : (
        <ManageBooking token={token} initial={{ status: ctx.status, startsAt: ctx.starts_at, typeName: ctx.type_name, ownerName: ctx.owner_name, durationMinutes: Math.round((Date.parse(ctx.ends_at) - Date.parse(ctx.starts_at)) / 60000), meetLink: ctx.meet_link, timezone: ctx.timezone, modality: ctx.modality, location: ctx.location }} />
      )}
    </BookingShell>
  );
}
