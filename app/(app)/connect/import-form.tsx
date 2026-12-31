"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { importAction, previewImportAction } from "./actions";

type Preview = Awaited<ReturnType<typeof previewImportAction>>;

export function ImportForm({ companyId }: { companyId: string }) {
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  return (
    <form action={importAction} className="space-y-3">
      <input type="hidden" name="company" value={companyId} /><input type="hidden" name="back" value={`/connect/${companyId}/contatos`} />
      <input type="hidden" name="csv" value={csv} />
      <Input type="file" accept=".csv,text/csv" aria-label="Arquivo CSV" onChange={async (e) => {
        const file = e.target.files?.[0];
        setPreview(null); setCsv("");
        if (!file || file.size > 2_000_000) return;
        const text = await file.text();
        setCsv(text); setPreview(await previewImportAction(text));
      }} />
      {preview && (
        <div className="rounded-md border border-border-subtle p-3 text-sm">
          <p className="font-medium">{preview.valid} válidos · {preview.invalid} com erro · {preview.duplicates} repetidos</p>
          <ul className="mt-1 text-xs text-foreground-secondary">{preview.sample.map((r) => <li key={r.line} className={r.ok ? "" : "text-danger"}>Linha {r.line}: {r.text}</li>)}</ul>
        </div>
      )}
      <p className="text-xs text-foreground-muted">Ter o telefone não autoriza marketing. Marque abaixo apenas se houver autorização comprovável.</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="marketing" /> Autorizaram receber marketing</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="utility" /> Autorizaram avisos de serviço</label>
      <Input name="evidence" placeholder="Como e quando a autorização foi obtida" maxLength={300} aria-label="Evidência da autorização" />
      <Button disabled={!preview?.valid}>Importar {preview?.valid ?? ""}</Button>
    </form>
  );
}
