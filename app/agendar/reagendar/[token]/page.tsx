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
    <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-4 py-12">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-semibold text-neutral-900">Reagendar reunião</h1>
        <p className="text-sm text-neutral-500">Escolha um novo horário para sua conversa com a Qarvon Media</p>
      </div>

      {result.status === "error" && (
        <div className="w-full rounded-lg border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
          {result.message}
        </div>
      )}

      {result.status === "success" && <RescheduleSlotPicker token={token} slots={result.slots ?? []} />}
    </div>
  );
}
