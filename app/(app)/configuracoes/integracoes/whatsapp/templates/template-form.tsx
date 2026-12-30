"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createTemplateAction, type CreateTemplateOutcome } from "@/lib/whatsapp/actions";
import { renderBody, TEMPLATE_CATEGORIES, TEMPLATE_LANGUAGES, variableIndexes } from "@/lib/whatsapp/templates";
import { MetaError } from "@/app/(app)/configuracoes/integracoes/whatsapp/meta-error";
import { MessagePreview } from "@/app/(app)/configuracoes/integracoes/whatsapp/preview";

export function TemplateForm({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<string>("pt_BR");
  const [category, setCategory] = useState<string>("UTILITY");
  const [body, setBody] = useState("");
  const [examples, setExamples] = useState<string[]>([]);
  const [result, setResult] = useState<CreateTemplateOutcome | null>(null);
  const [isPending, startTransition] = useTransition();
  const indexes = variableIndexes(body);
  const values = indexes.map((_, i) => examples[i] ?? "");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setResult(null);
    startTransition(async () => {
      const outcome = await createTemplateAction({ name, language, category, body, examples: values });
      setResult(outcome);
      if (outcome.success) router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
      <div className="space-y-4">
        <div>
          <Label htmlFor="tpl-name">Nome</Label>
          <Input id="tpl-name" value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/\s/g, "_"))} placeholder="confirmacao_reuniao" maxLength={512} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="tpl-language">Idioma</Label>
            <Select id="tpl-language" value={language} onChange={(e) => setLanguage(e.target.value)}>
              {TEMPLATE_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="tpl-category">Categoria</Label>
            <Select id="tpl-category" value={category} onChange={(e) => setCategory(e.target.value)}>
              {TEMPLATE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="tpl-body">Corpo da mensagem</Label>
          <Textarea id="tpl-body" rows={5} maxLength={1024} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Olá {{1}}, sua reunião está confirmada para {{2}}. Até lá!" required />
          <div className="mt-1 flex items-center justify-between">
            <Button type="button" variant="ghost" className="px-2 py-1 text-xs" onClick={() => setBody(`${body}{{${indexes.length + 1}}}`)}>Inserir variável</Button>
            <span className="text-xs text-foreground-muted">{body.length}/1024</span>
          </div>
        </div>
        {indexes.map((n, i) => (
          <div key={n}>
            <Label htmlFor={`tpl-ex-${n}`}>{`Exemplo para {{${n}}}`}</Label>
            <Input id={`tpl-ex-${n}`} value={values[i]} required onChange={(e) => setExamples(values.map((v, j) => (j === i ? e.target.value : v)))} />
          </div>
        ))}
        <Button type="submit" disabled={disabled || isPending}>{isPending ? "Enviando à Meta..." : "Submeter template à Meta"}</Button>
        {result?.success && (
          <p role="status" className="rounded-md bg-success-subtle px-3 py-2 text-sm text-success">
            Template enviado à Meta. ID: <code className="break-all">{result.id}</code> · status {result.status ?? "—"} · categoria {result.category ?? "—"}
          </p>
        )}
        {result && !result.success && <MetaError message={result.message} meta={result.meta} />}
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-foreground-secondary">Prévia</p>
        <MessagePreview body={renderBody(body, values)} />
      </div>
    </form>
  );
}
