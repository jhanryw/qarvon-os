"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DeleteRecordButton } from "@/components/ui/delete-record-button";
import { Input } from "@/components/ui/input";
import { formPublicUrl, slugifyForm, validateFormSlug } from "@/lib/public-forms/slug";
import { createFormAction, duplicateFormAction, importFormsAction, setFormStateAction } from "@/lib/public-forms/manager";

export interface FormRow { id: string; slug: string; name: string; status: "DRAFT" | "PUBLISHED" | "ARCHIVED"; published_version_id: string | null; sessions: number }
const STATUS = { DRAFT: "Rascunho / despublicado", PUBLISHED: "Publicado", ARCHIVED: "Arquivado" } as const;

export function FormsTable({ rows, publicHost }: { rows: FormRow[]; publicHost: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const slugError = slug ? validateFormSlug(slug) : null;

  function act(fn: () => Promise<{ status: string; message?: string; id?: string }>, openNew = false) {
    start(async () => {
      const r = await fn();
      setMsg(r.status === "success" ? null : (r.message ?? "Erro"));
      if (r.status === "success") { if (openNew && r.id) router.push(`/forms/${r.id}`); else router.refresh(); }
    });
  }
  const link = (f: FormRow) => formPublicUrl(publicHost, f.slug);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div><label className="text-xs text-foreground-secondary">Nome interno</label><Input value={name} onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugifyForm(e.target.value)); }} placeholder="Ex.: Captação ..." /></div>
        <div><label className="text-xs text-foreground-secondary">Slug</label><Input value={slug} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value); }} onBlur={() => setSlug(slugifyForm(slug))} placeholder="meu-formulario" />{slug && <p className={`mt-1 text-xs ${slugError ? "text-danger" : "text-foreground-secondary"}`}>{slugError ?? formPublicUrl(publicHost, slug)}</p>}</div>
        <Button disabled={pending || !!slugError || !slug || !name.trim()} onClick={() => act(() => createFormAction({ slug, name }), true)}>Criar formulário</Button>
        <Button variant="secondary" disabled={pending} onClick={() => start(async () => { const r = await importFormsAction(); setMsg(r.status === "success" ? (r.results ?? []).map((x) => `${x.slug}: ${x.result}`).join(" · ") : (r.message ?? "Erro")); router.refresh(); })}>Importar formulários do código</Button>
      </div>
      {msg && <p role="status" className="text-sm text-foreground-secondary">{msg}</p>}
      <div className="overflow-x-auto">
<table className="w-full text-sm">
        <thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-2">Nome</th><th>Slug</th><th>Estado</th><th>Sessões</th><th /></tr></thead>
        <tbody>
          {rows.map((f) => (
            <tr key={f.id} className="border-b border-border align-top">
              <td className="py-2 font-medium">{f.name}</td><td className="font-mono text-xs">{f.slug}</td><td>{STATUS[f.status]}</td><td>{f.sessions}</td>
              <td className="space-x-2 py-2 text-right text-xs">
                <Link className="underline" href={`/forms/${f.id}`}>Editar</Link>
                <Link className="underline" href={`/forms/respostas?form=${f.id}`}>Respostas</Link>
                {f.status === "PUBLISHED" && <button className="underline" onClick={() => void navigator.clipboard.writeText(link(f)).then(() => setMsg(`Link copiado: ${link(f)}`))}>Copiar link</button>}
                {f.status === "PUBLISHED" && <button className="underline" disabled={pending} onClick={() => act(() => setFormStateAction(f.id, "UNPUBLISH"))}>Despublicar</button>}
                {f.status === "DRAFT" && f.published_version_id && <button className="underline" disabled={pending} onClick={() => act(() => setFormStateAction(f.id, "REPUBLISH"))}>Publicar versão atual</button>}
                {f.status !== "ARCHIVED" && <button className="underline" disabled={pending} onClick={() => { const s = prompt("Slug do novo formulário (duplicata sem respostas):"); if (s) act(() => duplicateFormAction(f.id, { slug: s, name: `${f.name} (cópia)` })); }}>Duplicar</button>}
                <span className="inline-block align-middle"><DeleteRecordButton entity="form" id={f.id} label="Excluir" variant="ghost" /></span>
                {f.status === "ARCHIVED" ? <button className="underline" disabled={pending} onClick={() => act(() => setFormStateAction(f.id, "RESTORE"))}>Restaurar</button> : <button className="underline" disabled={pending} onClick={() => act(() => setFormStateAction(f.id, "ARCHIVE"))}>Arquivar</button>}
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={5} className="py-6 text-foreground-secondary">Nenhum formulário. Crie um ou importe os existentes.</td></tr>}
        </tbody>
      </table>
</div>
    </div>
  );
}
