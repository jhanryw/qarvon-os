import Link from "next/link";
import { must } from "@/lib/connect/db";
import { previewSegment, type Group } from "@/lib/connect/segments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { excludeFromSegmentAction, saveSegmentAction } from "../../actions";
import { RuleField } from "../../rule-builder";
import { loadCompany } from "../../server";
import { Field, Flash, Hidden, Section, Table, type Search } from "../../ui";

export default async function Segments({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps } = await loadCompany((await params).companyId);
  const segments = await must(deps.db.from("connect_segments").select("*").eq("company_id", company.id).order("name"), "segments");
  const current = segments.find((s) => s.id === q.ver);
  const preview = current ? await previewSegment(deps.db, current) : null;
  const base = `/connect/${company.id}/segmentos`;
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title="Segmentos" hint="Dinâmico: recalculado a cada uso. Estático: fotografia do momento em que foi salvo. Consentimento e supressão são revalidados em cada envio.">
        <Table head={["Nome", "Tipo", ""]} rows={segments.map((s) => [s.name, s.kind === "STATIC" ? `Estático (${s.member_ids.length})` : "Dinâmico", <Link key="v" href={`${base}?ver=${s.id}`} className="text-xs text-accent-strong underline">Ver e editar</Link>])} />
      </Section>
      {current && preview && (
        <Section title={`Prévia: ${current.name}`} hint={`${preview.total} contatos · ${preview.marketingEligible} elegíveis para marketing · ${current.excluded_ids.length} excluídos manualmente`}>
          <Table head={["Nome", "Telefone", ""]} empty="Nenhum contato corresponde."
            rows={preview.sample.map((c) => [c.name ?? "(sem nome)", c.phone ?? "", <form key="x" action={excludeFromSegmentAction}><Hidden company={company.id} back={`${base}?ver=${current.id}`} id={current.id} contact_id={c.id} /><button className="text-xs text-danger underline">Excluir do segmento</button></form>])} />
        </Section>
      )}
      <Section title={current ? "Editar segmento" : "Novo segmento"} actions={current ? <Link href={base} className="text-xs underline">Novo</Link> : undefined}>
        <form action={saveSegmentAction} className="space-y-3" key={current?.id ?? "novo"}>
          <Hidden company={company.id} back={current ? `${base}?ver=${current.id}` : base} id={current?.id ?? ""} />
          <div className="flex flex-wrap gap-3">
            <Field label="Nome" className="min-w-64"><Input name="name" required defaultValue={current?.name} /></Field>
            <Field label="Tipo"><Select name="kind" defaultValue={current?.kind ?? "DYNAMIC"}><option value="DYNAMIC">Dinâmico</option><option value="STATIC">Estático</option></Select></Field>
          </div>
          <RuleField name="definition" initial={current?.definition as unknown as Group | undefined} />
          <Button>Salvar e contar</Button>
        </form>
      </Section>
    </div>
  );
}
