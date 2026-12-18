"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { retryBookingSyncAction } from "@/lib/scheduling/booking-admin-actions";

export function RetrySyncButton({ bookingId }: { bookingId: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div>
      <button className="underline disabled:opacity-50" disabled={pending} onClick={() => start(async () => { const r = await retryBookingSyncAction(bookingId); setMsg(r.message ?? null); router.refresh(); })}>{pending ? "Reenviando…" : "Reenviar ao Google"}</button>
      {msg && <div className="mt-1 max-w-[16rem] text-foreground-secondary">{msg}</div>}
    </div>
  );
}
