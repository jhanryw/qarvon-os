import { getPublicBookingPageDataAction } from "@/lib/scheduling/public-actions";
import { BookingSlotPicker } from "@/app/agendar/[token]/booking-slot-picker";
import { NativeBooking } from "@/app/agendar/[token]/native-booking";
import { getBookingTypePublic, getSessionContext } from "@/lib/scheduling/booking-service";

export const dynamic = "force-dynamic";
const SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;
const ATTR_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid", "ttclid"];

// /agendar/<slug>: link público do tipo de agendamento (com ou sem formulário antes). /agendar/<token de 64 hex>: legado.
async function NativePage({ slug, sp }: { slug: string; sp: Record<string, string | string[] | undefined> }) {
  let type = null;
  try { type = await getBookingTypePublic(slug); } catch { /* indisponível: mensagem abaixo */ }
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const s = one(sp.s);
  // O token opaco liga o visitante à PRÓPRIA sessão do formulário; só vale para o tipo para o qual foi emitido.
  const ctx = type && /^[0-9a-f]{64}$/.test(s) ? await getSessionContext(s).catch(() => null) : null;
  const valid = ctx && type && ctx.booking_type_slug === type.slug ? ctx : null;
  const attribution = Object.fromEntries(ATTR_KEYS.map((k) => [k, one(sp[k]).slice(0, 200)]).filter(([, v]) => v));
  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center px-4 py-12">
      <div className="mb-6 text-center"><h1 className="text-2xl font-semibold text-neutral-900">Qarvon Media</h1></div>
      {!type ? (
        <div className="w-full rounded-lg border border-neutral-200 bg-white p-6 text-center text-sm text-neutral-600">Este link de agendamento não está disponível.</div>
      ) : (
        <NativeBooking
          type={{ slug: type.slug, name: type.name, description: type.description, ownerName: type.owner_name, durationMinutes: type.duration_minutes, modality: type.modality, location: type.location }}
          linkToken={valid ? s : null}
          prefill={{ name: valid?.name ?? null, email: valid?.email ?? null, phone: valid?.phone ?? null }}
          attribution={attribution}
        />
      )}
    </div>
  );
}

export default async function PublicBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  if (SLUG.test(token)) return <NativePage slug={token} sp={await searchParams} />;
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
