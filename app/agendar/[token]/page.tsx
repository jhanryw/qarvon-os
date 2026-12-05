import { getPublicBookingPageDataAction } from "@/lib/scheduling/public-actions";
import { BookingSlotPicker } from "@/app/agendar/[token]/booking-slot-picker";

export default async function PublicBookingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await getPublicBookingPageDataAction(token);

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-4 py-12">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-semibold text-neutral-900">Qarvon Media</h1>
        <p className="text-sm text-neutral-500">Agende sua conversa com nosso time comercial</p>
      </div>

      {result.status === "error" && (
        <div className="w-full rounded-lg border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
          {result.message}
        </div>
      )}

      {result.status === "success" && result.context?.status !== "PENDING" && (
        <div className="w-full rounded-lg border border-neutral-200 bg-white p-6 text-center text-sm text-neutral-600">
          {result.context?.status === "USED"
            ? "Este link já foi usado para confirmar uma reunião."
            : "Este link de agendamento não está mais disponível."}
        </div>
      )}

      {result.status === "success" && result.context?.status === "PENDING" && (
        <BookingSlotPicker token={token} leadName={result.context.leadName} slots={result.slots ?? []} />
      )}
    </div>
  );
}
