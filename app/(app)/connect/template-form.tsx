"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { saveTemplateAction } from "./actions";
import { Field } from "./ui";

type ButtonDef = { type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER"; text: string; url?: string; example?: string; phone_number?: string };
export type TemplateDraft = { id?: string; name: string; language: string; category: string; headerFormat: string; headerText: string; body: string; examples: string; footer: string; buttons: ButtonDef[] };
const EMPTY: TemplateDraft = { name: "", language: "pt_BR", category: "UTILITY", headerFormat: "", headerText: "", body: "", examples: "", footer: "", buttons: [] };

export function TemplateForm({ companyId, connections, initial = EMPTY }: { companyId: string; connections: { id: string; name: string }[]; initial?: TemplateDraft }) {
  const [d, setD] = useState(initial);
  const set = (patch: Partial<TemplateDraft>) => setD((x) => ({ ...x, ...patch }));
  const examples = d.examples.split("\n").map((x) => x.trim()).filter(Boolean);
  const auth = d.category === "AUTHENTICATION";
  const definition = {
    name: d.name, language: d.language, category: d.category, body: auth ? "código" : d.body, examples: auth ? [] : examples, buttons: auth ? [] : d.buttons,
    ...(d.footer && !auth ? { footer: d.footer } : {}), ...(d.headerFormat === "TEXT" && !auth ? { header: { format: "TEXT", text: d.headerText } } : {}), ...(auth ? { codeExpirationMinutes: 10 } : {}),
  };
  const preview = auth ? "123456 é seu código de verificação. Para sua segurança, não o compartilhe." : d.body.replace(/\{\{(\d+)\}\}/g, (m, i) => examples[Number(i) - 1] ?? m);
  const button = (i: number, patch: Partial<ButtonDef>) => set({ buttons: d.buttons.map((b, n) => (n === i ? { ...b, ...patch } : b)) });
  return (
    <form action={saveTemplateAction} className="grid gap-4 md:grid-cols-[2fr_1fr]">
      <div className="space-y-3">
        <input type="hidden" name="company" value={companyId} /><input type="hidden" name="back" value={`/connect/${companyId}/templates`} />
        <input type="hidden" name="id" value={d.id ?? ""} /><input type="hidden" name="definition" value={JSON.stringify(definition)} />
        <input type="hidden" name="header_format" value={auth ? "" : d.headerFormat} />
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Conta"><Select name="connection_id">{connections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Nome (a-z, 0-9, _)"><Input value={d.name} disabled={!!d.id} onChange={(e) => set({ name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} required /></Field>
          <Field label="Idioma"><Select value={d.language} disabled={!!d.id} onChange={(e) => set({ language: e.target.value })}><option value="pt_BR">Português (BR)</option><option value="en_US">Inglês (EUA)</option><option value="es">Espanhol</option></Select></Field>
          <Field label="Categoria"><Select value={d.category} onChange={(e) => set({ category: e.target.value })}><option value="UTILITY">Utilidade</option><option value="MARKETING">Marketing</option><option value="AUTHENTICATION">Autenticação</option></Select></Field>
        </div>
        {!auth && <>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Cabeçalho"><Select value={d.headerFormat} onChange={(e) => set({ headerFormat: e.target.value })}><option value="">Sem cabeçalho</option><option value="TEXT">Texto</option><option value="IMAGE">Imagem</option><option value="DOCUMENT">Documento PDF</option></Select></Field>
            {d.headerFormat === "TEXT" && <Field label="Texto do cabeçalho"><Input value={d.headerText} maxLength={60} onChange={(e) => set({ headerText: e.target.value })} /></Field>}
            {(d.headerFormat === "IMAGE" || d.headerFormat === "DOCUMENT") && <Field label="Arquivo de exemplo"><Input type="file" name="media" accept={d.headerFormat === "IMAGE" ? "image/jpeg,image/png" : "application/pdf"} required /></Field>}
          </div>
          <Field label="Corpo (variáveis {{1}}, {{2}}…)"><Textarea rows={4} maxLength={1024} value={d.body} onChange={(e) => set({ body: e.target.value })} required /></Field>
          <Field label="Exemplos das variáveis (um por linha)"><Textarea rows={2} value={d.examples} onChange={(e) => set({ examples: e.target.value })} /></Field>
          <Field label="Rodapé"><Input value={d.footer} maxLength={60} onChange={(e) => set({ footer: e.target.value })} /></Field>
          {d.buttons.map((b, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <Field label="Botão"><Select value={b.type} onChange={(e) => button(i, { type: e.target.value as ButtonDef["type"] })}><option value="QUICK_REPLY">Resposta rápida</option><option value="URL">Link</option><option value="PHONE_NUMBER">Ligar</option></Select></Field>
              <Field label="Texto"><Input value={b.text} maxLength={25} onChange={(e) => button(i, { text: e.target.value })} /></Field>
              {b.type === "URL" && <><Field label="https://…"><Input value={b.url ?? ""} onChange={(e) => button(i, { url: e.target.value })} /></Field>{b.url?.includes("{{1}}") && <Field label="Exemplo do link"><Input value={b.example ?? ""} onChange={(e) => button(i, { example: e.target.value })} /></Field>}</>}
              {b.type === "PHONE_NUMBER" && <Field label="Telefone"><Input value={b.phone_number ?? ""} onChange={(e) => button(i, { phone_number: e.target.value })} /></Field>}
              <Button type="button" variant="ghost" onClick={() => set({ buttons: d.buttons.filter((_, n) => n !== i) })}>Remover</Button>
            </div>
          ))}
          <Button type="button" variant="secondary" disabled={d.buttons.length >= 3} onClick={() => set({ buttons: [...d.buttons, { type: "QUICK_REPLY", text: "" }] })}>Adicionar botão</Button>
        </>}
        <div><Button disabled={!connections.length}>{d.id ? "Enviar alteração" : "Enviar para aprovação"}</Button></div>
      </div>
      <div aria-label="Pré-visualização" className="self-start rounded-lg bg-background-subtle p-3">
        <div className="rounded-lg bg-surface p-3 text-sm shadow-sm">
          {!auth && d.headerFormat === "TEXT" && <p className="font-semibold">{d.headerText}</p>}
          {!auth && (d.headerFormat === "IMAGE" || d.headerFormat === "DOCUMENT") && <p className="mb-2 rounded bg-background-subtle p-4 text-center text-xs text-foreground-muted">{d.headerFormat === "IMAGE" ? "Imagem" : "Documento"}</p>}
          <p className="whitespace-pre-wrap">{preview || "Sua mensagem aparece aqui."}</p>
          {!auth && d.footer && <p className="mt-1 text-xs text-foreground-muted">{d.footer}</p>}
        </div>
        {(auth ? [{ text: "Copiar código" }] : d.buttons).map((b, i) => <p key={i} className="mt-1 rounded-lg bg-surface p-2 text-center text-sm text-accent-strong">{b.text || "Botão"}</p>)}
      </div>
    </form>
  );
}
