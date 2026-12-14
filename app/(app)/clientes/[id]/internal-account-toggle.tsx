"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setClientInternalAction } from "@/lib/clients/actions";

export function InternalAccountToggle({ clientId, isInternal }: { clientId: string; isInternal: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function toggle() {
    const question = isInternal
      ? "Voltar a tratar como cliente comercial?"
      : "Marcar como conta interna? Ela não poderá ter contratos, cobranças ou serviços contratados.";
    if (!window.confirm(question)) return;
    setPending(true);
    const result = await setClientInternalAction({ clientId, isInternal: !isInternal });
    setPending(false);
    setError(result.status === "error" ? (result.message ?? "Falha ao salvar.") : null);
    router.refresh();
  }

  return (
    <div className="text-right">
      <Button type="button" variant="secondary" onClick={toggle} disabled={pending}>
        {isInternal ? "Tornar comercial" : "Marcar como interna"}
      </Button>
      {error && <p role="alert" className="mt-1 text-xs text-danger">{error}</p>}
    </div>
  );
}
