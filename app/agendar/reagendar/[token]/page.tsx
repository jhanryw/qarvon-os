import { BookingShell, bookingNotice } from "@/app/agendar/booking-shell";
import { getRescheduleSlotsAction } from "@/lib/scheduling/public-actions";
import { RescheduleSlotPicker } from "@/app/agendar/reagendar/[token]/reschedule-slot-picker";

export default async function ReschedulePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await getRescheduleSlotsAction(token);

  return (
    <BookingShell width="max-w-2xl">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-foreground sm:text-2xl">Reagendar reunião</h1>
        <p className="mt-1 text-sm text-foreground-secondary">Escolha um novo horário para sua conversa (Horário de Brasília).</p>
      </div>
      {result.status === "error" && <p role="alert" className={bookingNotice}>{result.message}</p>}
      {result.status === "success" && <RescheduleSlotPicker token={token} slots={result.slots ?? []} serverNow={new Date().toISOString()} />}
    </BookingShell>
  );
}
