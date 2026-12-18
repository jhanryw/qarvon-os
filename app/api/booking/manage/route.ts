import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { cancelBooking, listRescheduleSlots, rescheduleBooking } from "@/lib/scheduling/booking-service";
import { bookingErrorResponse, rateLimited } from "@/lib/scheduling/booking-http";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("slots"), token: z.string().regex(/^[0-9a-f]{64}$/) }),
  z.object({ action: z.literal("reschedule"), token: z.string().regex(/^[0-9a-f]{64}$/), startsAt: z.string().datetime({ offset: true }) }),
  z.object({ action: z.literal("cancel"), token: z.string().regex(/^[0-9a-f]{64}$/) }),
]);

export async function POST(request: NextRequest) {
  if (await rateLimited(request, "booking-manage", 15)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  try {
    const body = parsed.data;
    if (body.action === "slots") return NextResponse.json({ slots: (await listRescheduleSlots(body.token)).slots });
    if (body.action === "reschedule") return NextResponse.json({ ok: true, ...(await rescheduleBooking(body.token, body.startsAt)) });
    return NextResponse.json({ ok: true, ...(await cancelBooking(body.token)) });
  } catch (e) {
    return bookingErrorResponse(e);
  }
}
