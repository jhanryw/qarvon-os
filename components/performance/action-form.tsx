"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import type { FormState } from "@/lib/performance/actions";

// Envio sem o reset automático do React: os campos continuam mostrando o que foi salvo
// (um seletor resetado faria o próximo envio desfazer o vínculo).
export function ActionForm({ action, submit, children, className, clearOnSuccess }: { action: (s: FormState, f: FormData) => Promise<FormState>; submit: string; children?: ReactNode; className?: string; clearOnSuccess?: boolean }) {
  const [state, run, pending] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (clearOnSuccess && state.ok) ref.current?.reset(); }, [state, clearOnSuccess]);
  return (
    <form ref={ref} className={className} onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => run(data)); }}>
      {children}
      <div className="col-span-full flex items-center gap-2">
        <button disabled={pending} className="rounded-md border border-border px-3 py-1 text-sm disabled:opacity-50">{submit}</button>
        {state.message && <span role="status" className={`whitespace-pre-line text-xs ${state.ok ? "text-foreground-secondary" : "text-danger"}`}>{state.message}</span>}
      </div>
    </form>
  );
}
