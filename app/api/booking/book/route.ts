import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { schedulePush } from "@/lib/notifications/schedule";
import { createBooking } from "@/lib/scheduling/booking-service";
import { bookingErrorResponse, rateLimited } from "@/lib/scheduling/booking-http";

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid", "ttclid"] as const;
const schema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
  startsAt: z.string().datetime({ offset: true }),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().max(200).email(),
  phone: z.string().trim().max(30).optional().nullable(),
  idempotencyKey: z.string().uuid(),
  linkToken: z.string().regex(/^[0-9a-f]{64}$/).optional().nullable(),
  attribution: z.record(z.string(), z.string().max(200)).optional(),
}).strict();

export async function POST(request: NextRequest) {
  if (await rateLimited(request, "booking-book", 10)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  const raw = await request.text();
  if (raw.length > 4000) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 413 });
  const parsed = schema.safeParse((() => { try { return JSON.parse(raw); } catch { return null; } })());
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT", message: "Confira nome e e-mail." }, { status: 400 });
  const attribution = Object.fromEntries(Object.entries(parsed.data.attribution ?? {}).filter(([k]) => (UTM_KEYS as readonly string[]).includes(k)));
  try {
    const result = await createBooking({ ...parsed.data, attribution });
    schedulePush();
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return bookingErrorResponse(e);
  }
}
