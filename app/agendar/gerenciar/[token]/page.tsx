import { getManageContext } from "@/lib/scheduling/booking-service";
import { ManageBooking } from "./manage-booking";

export const dynamic = "force-dynamic";

export default async function ManageBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ctx = /^[0-9a-f]{64}$/.test(token) ? await getManageContext(token).catch(() => null) : null;
  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center px-4 py-12">
      <div className="mb-6 text-center"><h1 className="text-2xl font-semibold text-neutral-900">Qarvon Media</h1></div>
      {!ctx ? (
        <div className="w-full rounded-lg border border-neutral-200 bg-white p-6 text-center text-sm text-neutral-600">Este link não é válido.</div>
      ) : (
        <ManageBooking token={token} initial={{ status: ctx.status, startsAt: ctx.starts_at, typeName: ctx.type_name, ownerName: ctx.owner_name, durationMinutes: Math.round((Date.parse(ctx.ends_at) - Date.parse(ctx.starts_at)) / 60000), meetLink: ctx.meet_link }} />
      )}
    </div>
  );
}
