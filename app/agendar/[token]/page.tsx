import { BookingShell, bookingNotice } from "@/app/agendar/booking-shell";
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
    <BookingShell organizationName={type?.organization_name} logoUrl={type?.logo_url}>
      {!type ? (
        <p className={bookingNotice}>Este link de agendamento não está disponível.</p>
      ) : (
        <NativeBooking
          type={{ slug: type.slug, name: type.name, description: type.description, ownerName: type.owner_name, durationMinutes: type.duration_minutes, modality: type.modality, location: type.location, timezone: type.timezone }}
          linkToken={valid ? s : null}
          prefill={{ name: valid?.name ?? null, email: valid?.email ?? null, phone: valid?.phone ?? null }}
          attribution={attribution}
        />
      )}
    </BookingShell>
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
    <BookingShell width="max-w-2xl">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-foreground sm:text-2xl">Agende sua conversa</h1>
        <p className="mt-1 text-sm text-foreground-secondary">Escolha um horário com o nosso time comercial.</p>
      </div>
      {result.status === "error" && <p role="alert" className={bookingNotice}>{result.message}</p>}
      {result.status === "success" && result.context?.status !== "PENDING" && (
        <p className={bookingNotice}>{result.context?.status === "USED" ? "Este link já foi usado para confirmar uma reunião." : "Este link de agendamento não está mais disponível."}</p>
      )}
      {result.status === "success" && result.context?.status === "PENDING" && (
        <BookingSlotPicker token={token} leadName={result.context.leadName} slots={result.slots ?? []} serverNow={new Date().toISOString()} />
      )}
    </BookingShell>
  );
}
