"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createEndpointAction, createKeyAction } from "./actions";

type Result = { ok: true; secret: string } | { ok: false; message: string };

function SecretForm({ label, placeholder, options, submit }: { label: string; placeholder: string; options: readonly string[]; submit: (value: string, picked: string[]) => Promise<Result> }) {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-2" onSubmit={async (e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      setBusy(true);
      setResult(await submit(String(data.get("value")), data.getAll("option").map(String)));
      setBusy(false);
    }}>
      <Input name="value" required placeholder={placeholder} aria-label={placeholder} />
      <div className="flex flex-wrap gap-3 text-xs">{options.map((o) => <label key={o} className="flex items-center gap-1"><input type="checkbox" name="option" value={o} />{o}</label>)}</div>
      <Button disabled={busy}>{label}</Button>
      {result?.ok && <p role="status" className="break-all rounded-md bg-warning-subtle p-3 text-sm">Copie agora, não será mostrado de novo: <code className="font-mono">{result.secret}</code></p>}
      {result && !result.ok && <p role="alert" className="text-sm text-danger">{result.message}</p>}
    </form>
  );
}

export const KeyForm = ({ companyId, scopes }: { companyId: string; scopes: readonly string[] }) =>
  <SecretForm label="Gerar chave" placeholder="Nome da chave (ex.: n8n)" options={scopes} submit={(name, picked) => createKeyAction(companyId, name, picked)} />;
export const EndpointForm = ({ companyId, events }: { companyId: string; events: readonly string[] }) =>
  <SecretForm label="Adicionar destino" placeholder="https://…" options={events} submit={(url, picked) => createEndpointAction(companyId, url, picked)} />;
