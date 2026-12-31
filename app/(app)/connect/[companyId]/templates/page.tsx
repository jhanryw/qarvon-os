import Link from "next/link";
import { must } from "@/lib/connect/db";
import { componentsOf } from "@/lib/connect/templates";
import { Button } from "@/components/ui/button";
import { connectionAction, templateAction } from "../../actions";
import { loadCompany } from "../../server";
import { TemplateForm, type TemplateDraft } from "../../template-form";
import { Badge, Flash, Hidden, Section, Table, when, type Search } from "../../ui";

export default async function Templates({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps } = await loadCompany((await params).companyId);
  const [connections, templates] = await Promise.all([
    must(deps.db.from("connect_connections").select("id,name,waba_id").eq("company_id", company.id).eq("status", "CONNECTED"), "connections"),
    must(deps.db.from("connect_templates").select("*").eq("company_id", company.id).order("name"), "templates"),
  ]);
  const base = `/connect/${company.id}/templates`;
  const editing = templates.find((t) => t.id === q.editar);
  let initial: TemplateDraft | undefined;
  if (editing) {
    const parts = componentsOf(editing);
    const by = (type: string) => parts.find((p) => p.type === type);
    initial = {
      id: editing.id, name: editing.name, language: editing.language, category: editing.category, headerFormat: by("HEADER")?.format ?? "", headerText: by("HEADER")?.text ?? "",
      body: by("BODY")?.text ?? "", examples: ((by("BODY")?.example as { body_text?: string[][] } | undefined)?.body_text?.[0] ?? []).join("\n"), footer: by("FOOTER")?.text ?? "",
      buttons: (by("BUTTONS")?.buttons ?? []).map((b) => ({ type: b.type as "QUICK_REPLY" | "URL" | "PHONE_NUMBER", text: b.text ?? "", url: b.url, phone_number: b.phone_number })),
    };
  }
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title="Templates" hint="Aprovação, qualidade e rejeição são informadas pela Meta."
        actions={<span className="flex gap-2">{connections.map((c) => <form key={c.id} action={connectionAction}><Hidden company={company.id} back={base} id={c.id} op="templates" /><Button variant="secondary">Sincronizar {c.name ?? c.waba_id}</Button></form>)}</span>}>
        <Table head={["Nome", "Idioma", "Categoria", "Situação", "Qualidade / motivo", ""]} empty="Sincronize ou crie o primeiro template."
          rows={templates.map((t) => [
            <span key="n" className={t.archived_at ? "text-foreground-muted line-through" : "font-medium"}>{t.name}</span>, t.language, t.category, <Badge key="s" value={t.status} />,
            [t.quality, t.rejected_reason, `sinc. ${when(t.synced_at, company.timezone)}`].filter(Boolean).join(" · "),
            <span key="a" className="flex flex-wrap items-center gap-2">
              {["APPROVED", "REJECTED", "PAUSED"].includes(t.status) && <Link href={`${base}?editar=${t.id}`} className="text-xs text-accent-strong underline">Editar</Link>}
              <form action={templateAction}><Hidden company={company.id} back={base} id={t.id} op="archive" /><button className="text-xs underline">{t.archived_at ? "Restaurar" : "Arquivar"}</button></form>
              <details><summary className="cursor-pointer text-xs text-danger">Excluir</summary><form action={templateAction}><Hidden company={company.id} back={base} id={t.id} op="delete" /><Button variant="danger" className="mt-1 px-2 py-1 text-xs">Confirmar exclusão na Meta</Button></form></details>
            </span>,
          ])} />
      </Section>
      <Section title={initial ? `Editar ${initial.name}` : "Novo template"}>
        <TemplateForm key={initial?.id ?? "novo"} companyId={company.id} connections={connections.map((c) => ({ id: c.id, name: c.name ?? c.waba_id }))} initial={initial} />
      </Section>
    </div>
  );
}
