"use client";

import { useState } from "react";

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [message, setMessage] = useState("");
  return (
    <div className="mt-2 flex items-center gap-2">
      <button type="button" className="rounded-md border border-border px-3 py-1 text-sm"
        onClick={() => navigator.clipboard.writeText(text).then(() => setMessage("Copiado."), () => setMessage("Não foi possível copiar. Selecione o texto e copie."))}>
        {label}
      </button>
      <span role="status" className="text-xs text-foreground-muted">{message}</span>
    </div>
  );
}
