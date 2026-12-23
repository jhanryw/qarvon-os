import { NextResponse, type NextRequest } from "next/server";
import { getBookingTypePublic, listSlots, BookingError } from "@/lib/scheduling/booking-service";
import { bookingErrorResponse, rateLimited } from "@/lib/scheduling/booking-http";

export const dynamic = "force-dynamic";
const SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;

// Rota pública: só intervalos livres. Nada do conteúdo da agenda do responsável sai daqui.
export async function GET(request: NextRequest) {
  if (await rateLimited(request, "booking-slots", 30)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  if (!SLUG.test(slug)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  try {
    const type = await getBookingTypePublic(slug);
    if (!type) throw new BookingError("NOT_FOUND", "Link de agendamento indisponível.");
    return NextResponse.json({ slots: await listSlots(type), serverNow: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return bookingErrorResponse(e);
  }
}
