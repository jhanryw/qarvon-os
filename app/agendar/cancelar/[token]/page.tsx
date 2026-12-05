import { CancelAppointmentButton } from "@/app/agendar/cancelar/[token]/cancel-button";

export default async function CancelAppointmentPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 py-12">
      <div className="w-full rounded-lg border border-neutral-200 bg-white p-6 text-center">
        <h1 className="mb-2 text-lg font-semibold text-neutral-900">Cancelar reunião</h1>
        <p className="mb-4 text-sm text-neutral-600">Confirme para cancelar sua reunião com a Qarvon Media.</p>
        <CancelAppointmentButton token={token} />
      </div>
    </div>
  );
}
