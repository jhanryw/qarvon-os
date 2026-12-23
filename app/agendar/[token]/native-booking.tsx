"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { CalendarSkeleton, SlotCalendar, type PublicSlot } from "@/app/agendar/slot-calendar";
import { fullLabel, timeZoneLabel } from "@/app/agendar/date-labels";
import { MeetingInfo } from "@/app/agendar/meeting-info";
import { bookingCard, field, primaryButton } from "@/app/agendar/booking-shell";

export interface NativeBookingProps {
  type: { slug: string; name: string; description: string | null; ownerName: string; durationMinutes: number; modality: "ONLINE" | "IN_PERSON"; location: string | null; timezone: string };
  linkToken: string | null;
  prefill: { name: string | null; email: string | null; phone: string | null };
  attribution: Record<string, string>;
}
type Loaded = { status: "loading" } | { status: "ready"; slots: PublicSlot[]; serverNow: string } | { status: "unavailable" } | { status: "error" };
interface Confirmation { startsAt: string; manageToken: string; sync: "SYNCED" | "FAILED"; meetLink: string | null }

export function NativeBooking({ type, linkToken, prefill, attribution }: NativeBookingProps) {
  const tz = type.timezone;
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [slot, setSlot] = useState<PublicSlot | null>(null);
  const [name, setName] = useState(prefill.name ?? "");
  const [email, setEmail] = useState(prefill.email ?? "");
  const [phone, setPhone] = useState(prefill.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<Confirmation | null>(null);
  const keyRef = useRef<string | null>(null); // a mesma chave em todas as tentativas deste agendamento: sem duplicar
  const confirmRef = useRef<HTMLDivElement>(null);

  const slug = type.slug;
  async function fetchSlots(): Promise<Loaded> {
    try {
      const res = await fetch(`/api/booking/slots?slug=${encodeURIComponent(slug)}`, { cache: "no-store" });
      if (res.status === 503) return { status: "unavailable" };
      if (!res.ok) return { status: "error" };
      const body = (await res.json()) as { slots: PublicSlot[]; serverNow?: string };
      return { status: "ready", slots: body.slots, serverNow: body.serverNow ?? new Date().toISOString() };
    } catch { return { status: "error" }; }
  }
  function load() { setLoaded({ status: "loading" }); void fetchSlots().then(setLoaded); }
  useEffect(() => {
    let alive = true;
    const refresh = () => void fetchSlots().then((r) => { if (alive) setLoaded((old) => (r.status === "ready" || old.status !== "ready" ? r : old)); });
    refresh();
    // quem volta à aba depois de um tempo não vê disponibilidade velha
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; document.removeEventListener("visibilitychange", onVisible); };
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (slot) confirmRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [slot]);

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (!slot || busy) return;
    setBusy(true); setMessage(null);
    keyRef.current ??= crypto.randomUUID();
    try {
      const res = await fetch("/api/booking/book", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: type.slug, startsAt: slot.startsAt, name, email, phone: phone || null, idempotencyKey: keyRef.current, linkToken, attribution }),
      });
      const body = (await res.json().catch(() => null)) as (Confirmation & { ok?: boolean; message?: string }) | null;
      if (res.ok && body?.ok) return setDone({ startsAt: body.startsAt ?? slot.startsAt, manageToken: body.manageToken, sync: body.sync, meetLink: body.meetLink });
      setMessage(body?.message ?? "Não foi possível confirmar agora. Tente novamente.");
      if (res.status === 409 || res.status === 503) { setSlot(null); load(); }
    } catch { setMessage("Falha de conexão. Seus dados foram mantidos: tente confirmar novamente."); }
    finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className={`${bookingCard} mx-auto max-w-lg p-6 text-center sm:p-8`}>
        <CheckCircle2 className="mx-auto size-12 text-accent-strong" aria-hidden />
        <h1 className="mt-3 text-xl font-semibold text-foreground">Reunião confirmada</h1>
        <p className="mt-3 text-base font-medium text-foreground">{fullLabel(done.startsAt, tz)}</p>
        <p className="mt-1 text-sm text-foreground-muted">{type.name} · {type.durationMinutes} min · {timeZoneLabel(tz, new Date(done.startsAt))}</p>
        <p className="mt-5 text-sm leading-relaxed text-foreground-secondary">
          {done.sync === "SYNCED" ? `Enviamos o convite do Google Calendar para ${email}. Aceite-o para adicionar à sua agenda.` : "Seu horário está reservado. O convite por e-mail ainda não foi enviado — nossa equipe fará o reenvio."}
        </p>
        {done.meetLink && <a href={done.meetLink} className={`${primaryButton} mt-5`}>Link da reunião (Google Meet)</a>}
        {type.modality === "IN_PERSON" && type.location && <p className="mt-3 text-sm text-foreground-secondary">Local: {type.location}</p>}
        <a href={`/agendar/gerenciar/${done.manageToken}`} className="mt-4 flex min-h-11 items-center justify-center text-sm font-medium text-accent-strong underline">Reagendar ou cancelar</a>
      </div>
    );
  }

  const needsName = !prefill.name, needsEmail = !prefill.email, direct = !linkToken;
  return (
    <div className={`${bookingCard} md:grid md:grid-cols-[260px_minmax(0,1fr)]`}>
      <aside className="border-b border-border p-5 sm:p-6 md:border-b-0 md:border-r">
        <MeetingInfo name={type.name} hostName={type.ownerName} durationMinutes={type.durationMinutes} modality={type.modality} location={type.location} timeZone={tz} description={type.description} />
      </aside>
      <section aria-label="Escolha data e horário" className="min-w-0 p-4 sm:p-6">
        {loaded.status === "loading" && <CalendarSkeleton />}
        {loaded.status === "unavailable" && <p role="alert" className="rounded-lg bg-warning-subtle px-4 py-6 text-center text-sm text-warning">Os horários estão temporariamente indisponíveis porque não conseguimos confirmar a agenda agora. Tente novamente em alguns minutos.</p>}
        {loaded.status === "error" && <p role="alert" className="rounded-lg bg-danger-subtle px-4 py-6 text-center text-sm text-danger">Não foi possível carregar os horários. <button type="button" className="font-semibold underline" onClick={() => load()}>Tentar de novo</button></p>}
        {loaded.status === "ready" && <SlotCalendar slots={loaded.slots} serverNow={loaded.serverNow} timeZone={tz} selected={slot?.startsAt ?? null} onSelect={setSlot} />}

        {message && !slot && <p role="alert" className="mt-4 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">{message}</p>}
        {slot && (
          <div ref={confirmRef}>
            <form onSubmit={(e) => void confirm(e)} className="mt-6 space-y-3 border-t border-border pt-5">
              <p className="text-base font-semibold text-foreground">{fullLabel(slot.startsAt, tz)}</p>
              {!needsName && !needsEmail && <p className="text-sm text-foreground-secondary">Reservando para {prefill.name} ({prefill.email}).</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                {needsName && <input aria-label="Seu nome" autoComplete="name" placeholder="Seu nome" value={name} onChange={(e) => setName(e.target.value)} className={field} />}
                {needsEmail && <input aria-label="Seu e-mail" type="email" autoComplete="email" placeholder="Seu e-mail (para o convite)" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />}
                {direct && <input aria-label="WhatsApp (opcional)" type="tel" autoComplete="tel" placeholder="WhatsApp (opcional)" value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />}
              </div>
              {message && <p role="alert" className="text-sm text-danger">{message}</p>}
              <button type="submit" disabled={busy || name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(email)} className={`${primaryButton} w-full sm:w-auto`}>{busy ? "Confirmando…" : "Confirmar reunião"}</button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
