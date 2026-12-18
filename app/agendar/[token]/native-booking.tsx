"use client";

import { useEffect, useRef, useState } from "react";
import { SlotCalendar, fullLabel, useVisitorTimeZone, type PublicSlot } from "@/app/agendar/slot-calendar";

export interface NativeBookingProps {
  type: { slug: string; name: string; description: string | null; ownerName: string; durationMinutes: number; modality: "ONLINE" | "IN_PERSON"; location: string | null };
  linkToken: string | null;
  prefill: { name: string | null; email: string | null; phone: string | null };
  attribution: Record<string, string>;
}
type Loaded = { status: "loading" } | { status: "ready"; slots: PublicSlot[] } | { status: "unavailable" } | { status: "error" };
interface Confirmation { startsAt: string; manageToken: string; sync: "SYNCED" | "FAILED"; meetLink: string | null }

export function NativeBooking({ type, linkToken, prefill, attribution }: NativeBookingProps) {
  const tz = useVisitorTimeZone();
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [slot, setSlot] = useState<PublicSlot | null>(null);
  const [name, setName] = useState(prefill.name ?? "");
  const [email, setEmail] = useState(prefill.email ?? "");
  const [phone, setPhone] = useState(prefill.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<Confirmation | null>(null);
  const keyRef = useRef<string | null>(null); // a mesma chave em todas as tentativas deste agendamento: sem duplicar

  const slug = type.slug;
  async function fetchSlots(): Promise<Loaded> {
    try {
      const res = await fetch(`/api/booking/slots?slug=${encodeURIComponent(slug)}`, { cache: "no-store" });
      if (res.status === 503) return { status: "unavailable" };
      if (!res.ok) return { status: "error" };
      return { status: "ready", slots: ((await res.json()) as { slots: PublicSlot[] }).slots };
    } catch { return { status: "error" }; }
  }
  function load() { setLoaded({ status: "loading" }); void fetchSlots().then(setLoaded); }
  useEffect(() => { let alive = true; void fetchSlots().then((r) => { if (alive) setLoaded(r); }); return () => { alive = false; }; }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirm() {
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
      <div className="w-full rounded-lg border border-neutral-200 bg-white p-6 text-center">
        <h2 className="text-lg font-semibold text-neutral-900">Reunião confirmada</h2>
        <p className="mt-2 text-sm capitalize text-neutral-700">{fullLabel(done.startsAt, tz)}</p>
        <p className="mt-1 text-xs text-neutral-500">{type.name} · {type.durationMinutes} min · {tz}</p>
        <p className="mt-4 text-sm text-neutral-600">
          {done.sync === "SYNCED" ? `Enviamos o convite do Google Calendar para ${email}. Aceite-o para adicionar à sua agenda.` : "Seu horário está reservado. O convite por e-mail ainda não foi enviado — nossa equipe fará o reenvio."}
        </p>
        {done.meetLink && <a href={done.meetLink} className="mt-3 inline-block text-sm text-neutral-900 underline">Link da reunião (Google Meet)</a>}
        {type.modality === "IN_PERSON" && type.location && <p className="mt-3 text-sm text-neutral-700">Local: {type.location}</p>}
        <a href={`/agendar/gerenciar/${done.manageToken}`} className="mt-5 block text-xs text-neutral-500 underline">Reagendar ou cancelar</a>
      </div>
    );
  }

  const needsName = !prefill.name, needsEmail = !prefill.email, direct = !linkToken;
  return (
    <div className="w-full rounded-lg border border-neutral-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-neutral-900">{type.name}</h2>
      <p className="mt-1 text-xs text-neutral-500">com {type.ownerName} · {type.durationMinutes} min · {type.modality === "ONLINE" ? "Online" : `Presencial${type.location ? ` — ${type.location}` : ""}`}</p>
      {type.description && <p className="mt-2 text-sm text-neutral-600">{type.description}</p>}
      <p className="mb-4 mt-3 text-xs text-neutral-500">Fuso horário: {tz}</p>

      {loaded.status === "loading" && <p className="text-sm text-neutral-500">Carregando horários…</p>}
      {loaded.status === "unavailable" && <p role="alert" className="text-sm text-neutral-700">Os horários estão temporariamente indisponíveis porque não conseguimos confirmar a agenda agora. Tente novamente em alguns minutos.</p>}
      {loaded.status === "error" && <p role="alert" className="text-sm text-red-700">Não foi possível carregar os horários. <button className="underline" onClick={() => load()}>Tentar de novo</button></p>}
      {loaded.status === "ready" && <SlotCalendar slots={loaded.slots} timeZone={tz} selected={slot?.startsAt ?? null} onSelect={setSlot} />}

      {slot && (
        <div className="mt-5 space-y-3 border-t border-neutral-200 pt-4">
          <p className="text-sm font-medium capitalize text-neutral-900">{fullLabel(slot.startsAt, tz)}</p>
          {!needsName && !needsEmail && <p className="text-xs text-neutral-500">Reservando para {prefill.name} ({prefill.email}).</p>}
          {needsName && <input aria-label="Seu nome" placeholder="Seu nome" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm" />}
          {needsEmail && <input aria-label="Seu e-mail" type="email" placeholder="Seu e-mail (para o convite)" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm" />}
          {direct && <input aria-label="WhatsApp (opcional)" placeholder="WhatsApp (opcional)" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm" />}
          {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
          <button type="button" onClick={() => void confirm()} disabled={busy || name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(email)}
            className="w-full rounded-md bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">{busy ? "Confirmando…" : "Confirmar reunião"}</button>
        </div>
      )}
    </div>
  );
}
