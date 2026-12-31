import Link from "next/link";
import { can } from "@/lib/auth/permissions";
import { must } from "@/lib/connect/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveContactAction } from "../../actions";
import { ContactFields } from "../../contact-fields";
import { ImportForm } from "../../import-form";
import { loadCompany } from "../../server";
import { Field, Flash, Hidden, Section, Table, when, type Search } from "../../ui";

export default async function Contacts({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps, profile } = await loadCompany((await params).companyId, "connect.use");
  const admin = can(profile.role, "connect.manage");
  const page = Math.max(1, Number(q.p) || 1);
  const term = (q.q ?? "").replace(/[^\p{L}\p{N} +]/gu, "").trim().slice(0, 60); // sem operadores do PostgREST
  let query = deps.db.from("connect_contacts").select("*", { count: "exact" }).eq("company_id", company.id);
  if (term) query = query.or(`name.ilike.%${term}%,phone.ilike.%${term.replace(/\D/g, "") || term}%`);
  const { data, count } = await query.order("created_at", { ascending: false }).range((page - 1) * 50, page * 50 - 1);
  const suppressions = await must(deps.db.from("connect_suppressions").select("*").eq("company_id", company.id).order("created_at", { ascending: false }).limit(20), "suppressions");
  const base = `/connect/${company.id}/contatos`;
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title={`Contatos (${count ?? 0})`} actions={admin ? <a href={`/api/connect/export?company=${company.id}`} className="text-sm text-accent-strong underline">Exportar CSV</a> : undefined}>
        <form className="mb-3 flex gap-2"><Input name="q" defaultValue={term} placeholder="Buscar por nome ou telefone" aria-label="Buscar contatos" className="max-w-sm" /><Button variant="secondary">Buscar</Button></form>
        <Table head={["Nome", "Telefone", "Tags", "Marketing", "Última interação"]} empty="Nenhum contato."
          rows={(data ?? []).map((c) => [
            <Link key="n" href={`${base}/${c.id}`} className="font-medium text-accent-strong hover:underline">{c.name ?? "(sem nome)"}</Link>,
            c.phone ?? "identificador do WhatsApp", c.tags.join(", "), c.opted_out_at ? "Descadastrado" : c.consent_marketing ? "Autorizado" : "Sem autorização",
            when(c.last_interaction_at, company.timezone),
          ])} />
        <p className="mt-3 flex gap-3 text-sm">{page > 1 && <Link href={`${base}?p=${page - 1}`}>← Anterior</Link>}{(count ?? 0) > page * 50 && <Link href={`${base}?p=${page + 1}`}>Próxima →</Link>}</p>
      </Section>
      <Section title="Novo contato">
        <form action={saveContactAction} className="grid gap-3 md:grid-cols-3">
          <Hidden company={company.id} back={base} />
          <Field label="Telefone (com DDD)"><Input name="phone" required /></Field>
          <ContactFields />
          <div className="md:col-span-3"><Button>Adicionar</Button></div>
        </form>
      </Section>
      {admin && <Section title="Importar CSV" hint="Colunas: telefone, nome, tags, status, nascimento, adesao, vencimento, unidade, regional, consultor. Demais colunas viram campos personalizados."><ImportForm companyId={company.id} /></Section>}
      <Section title="Lista de supressão" hint="Quem está aqui não recebe marketing, mesmo se for reimportado.">
        <Table head={["Identificador", "Motivo", "Quando"]} rows={suppressions.map((s) => [s.identifier, s.reason, when(s.created_at, company.timezone)])} />
      </Section>
    </div>
  );
}
