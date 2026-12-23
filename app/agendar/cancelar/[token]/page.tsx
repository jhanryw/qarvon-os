import { BookingShell, bookingCard } from "@/app/agendar/booking-shell";
import { CancelAppointmentButton } from "@/app/agendar/cancelar/[token]/cancel-button";

export default async function CancelAppointmentPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <BookingShell width="max-w-md">
      <div className={`${bookingCard} p-6 text-center`}>
        <h1 className="mb-2 text-lg font-semibold text-foreground">Cancelar reunião</h1>
        <p className="mb-5 text-sm text-foreground-secondary">Confirme para cancelar sua reunião.</p>
        <CancelAppointmentButton token={token} />
      </div>
    </BookingShell>
  );
}
