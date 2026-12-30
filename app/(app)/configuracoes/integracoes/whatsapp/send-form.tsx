"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { sendTestMessageAction } from "@/lib/whatsapp/actions";
import type { SendOutcome } from "@/lib/whatsapp/service";
import { renderBody, type MessageTemplate } from "@/lib/whatsapp/templates";
import { MetaError } from "@/app/(app)/configuracoes/integracoes/whatsapp/meta-error";
import { MessagePreview } from "@/app/(app)/configuracoes/integracoes/whatsapp/preview";

const keyOf = (t: MessageTemplate) => `${t.name}|${t.language}`;

export function SendForm({ templates, defaultRecipient, disabled }: { templates: MessageTemplate[]; defaultRecipient: string; disabled: boolean }) {
  const router = useRouter();
  const [recipient, setRecipient] = useState(defaultRecipient);
  const [selected, setSelected] = useState(() => keyOf(templates.find((t) => t.name === "hello_world") ?? templates[0]));
  const [params, setParams] = useState<string[]>([]);
  const [result, setResult] = useState<SendOutcome | null>(null);
  const [isPending, startTransition] = useTransition();
  const template = templates.find((t) => keyOf(t) === selected) ?? templates[0];
  const values = Array.from({ length: template.variableCount }, (_, i) => params[i] ?? "");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setResult(null);
    startTransition(async () => {
      setResult(await sendTestMessageAction({ recipient, templateName: template.name, language: template.language, params: values }));
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
      <div className="space-y-4">
        <div>
          <Label htmlFor="wa-recipient">Destinatário (com DDI)</Label>
          <Input id="wa-recipient" inputMode="tel" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="55DDDNÚMERO" required />
          <p className="mt-1 text-xs text-foreground-muted">Somente números autorizados para teste recebem envios.</p>
        </div>
        <div>
          <Label htmlFor="wa-template">Template</Label>
          <Select id="wa-template" value={selected} onChange={(e) => { setSelected(e.target.value); setParams([]); setResult(null); }}>
            {templates.map((t) => <option key={keyOf(t)} value={keyOf(t)}>{t.name} ({t.language})</option>)}
          </Select>
        </div>
        {values.map((value, i) => (
          <div key={i}>
            <Label htmlFor={`wa-var-${i}`}>{`Variável {{${i + 1}}}`}</Label>
            <Input id={`wa-var-${i}`} value={value} required onChange={(e) => setParams(values.map((v, j) => (j === i ? e.target.value : v)))} />
          </div>
        ))}
        <Button type="submit" disabled={disabled || isPending}>{isPending ? "Enviando..." : "Enviar mensagem de teste"}</Button>

        {result?.success && (
          <div role="status" className="rounded-md bg-success-subtle px-3 py-2 text-sm text-success">
            <p className="font-medium">Mensagem aceita pela Meta{result.messageStatus ? ` (${result.messageStatus})` : ""}.</p>
            <p className="mt-1 break-all">ID da mensagem: <code>{result.messageId}</code></p>
            {result.waId && <p className="mt-1">WhatsApp ID do destinatário: {result.waId}</p>}
            <p className="mt-1 text-xs">Aceita não significa entregue: confirme no WhatsApp do destinatário.</p>
            {!result.recorded && <p className="mt-1 text-warning">O envio foi feito, mas não pôde ser gravado no histórico.</p>}
          </div>
        )}
        {result && !result.success && <MetaError message={result.message} meta={result.meta} />}
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-foreground-secondary">Prévia</p>
        <MessagePreview header={template.header} body={renderBody(template.body, values)} footer={template.footer} />
      </div>
    </form>
  );
}
