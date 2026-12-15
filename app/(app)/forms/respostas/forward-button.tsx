"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { forwardToCrmAction } from "@/lib/public-forms/manager";

export function ForwardButton({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span>
      <button className="underline disabled:opacity-50" disabled={pending} onClick={() => { if (!confirm("Encaminhar este contato ao CRM como lead?")) return; start(async () => { const r = await forwardToCrmAction(sessionId); if (r.status === "success") router.refresh(); else setErr(r.message ?? "Erro"); }); }}>Encaminhar ao CRM</button>
      {err && <span className="ml-1 text-danger">{err}</span>}
    </span>
  );
}
