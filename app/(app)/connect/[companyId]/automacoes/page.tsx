import Link from "next/link";
import { definitionSchema, TRIGGERS, type Definition } from "@/lib/connect/automations";
import { must } from "@/lib/connect/db";
import { PRESETS } from "@/lib/connect/integrations";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { automationAction } from "../../actions";
import { FlowBuilder } from "../../flow-builder";
import { loadCompany } from "../../server";
import { Badge, Flash, Hidden, Section, Table, when, type Search } from "../../ui";

export default async function Automations({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps } = await loadCompany((await params).companyId);
  const [automations, numbers, templates, endpoints, contacts, runs] = await Promise.all([
    must(deps.db.from("connect_automations").select("*").eq("company_id", company.id).order("created_at"), "automations"),
    must(deps.db.from("connect_numbers").select("*").eq("company_id", company.id), "numbers"),
    must(deps.db.from("connect_templates").select("*").eq("company_id", company.id).eq("status", "APPROVED"), "templates"),
    must(deps.db.from("connect_outbound_endpoints").select("id,url").eq("company_id", company.id), "endpoints"),
    must(deps.db.from("connect_contacts").select("id,name,phone").eq("company_id", company.id).order("created_at", { ascending: false }).limit(100), "contacts"),
    must(deps.db.from("connect_automation_runs").select("*").eq("company_id", company.id).order("created_at", { ascending: false }).limit(30), "runs"),
  ]);
  const base = `/connect/${company.id}/automacoes`;
  const current = automations.find((a) => a.id === q.editar);
  const preset = PRESETS.find((p) => p.key === q.modelo);
  const initial = current
    ? { id: current.id, name: current.name, definition: definitionSchema.safeParse(current.definition).data }
    : preset
      ? { name: preset.name, definition: { trigger: { days: 0, time: "09:00", weekdays: [0, 1, 2, 3, 4, 5, 6], ...preset.trigger }, steps: [{ type: "wait", minutes: 1 }] } as Definition }
      : undefined;
  return (
    <div className="space-y-4">
      <Flash params={q} />
      <Section title="Fluxos" hint="Nascem desligados. Alterar um fluxo o desliga de novo. Sem IA: as regras são exatamente as que você montar.">
        <Table head={["Nome", "Gatilho", "Situação", "Simular com um contato", ""]} empty="Nenhum fluxo."
          rows={automations.map((a) => {
            const t = definitionSchema.safeParse(a.definition).data?.trigger.type;
            return [
              <Link key="n" href={`${base}?editar=${a.id}`} className="font-medium text-accent-strong hover:underline">{a.name} <span className="text-xs text-foreground-muted">v{a.version}</span></Link>,
              t ? TRIGGERS[t] : "—", a.active ? "Ligada" : "Desligada",
              <form key="s" action={automationAction} className="flex gap-1"><Hidden company={company.id} back={base} id={a.id} op="simulate" /><Select name="contact_id" aria-label="Contato" className="w-44" required>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name ?? c.phone}</option>)}</Select><Button variant="secondary">Simular</Button></form>,
              <form key="a" action={automationAction}><Hidden company={company.id} back={base} id={a.id} op={a.active ? "deactivate" : "activate"} /><Button variant={a.active ? "secondary" : "primary"}>{a.active ? "Desligar" : "Ligar"}</Button></form>,
            ];
          })} />
      </Section>
      <Section title={current ? "Editar fluxo" : "Novo fluxo"} hint={<span>Modelos: {PRESETS.map((p) => <Link key={p.key} href={`${base}?modelo=${p.key}`} className="mr-2 underline">{p.name}</Link>)}</span>}>
        <FlowBuilder key={current?.id ?? preset?.key ?? "novo"} companyId={company.id} initial={initial}
          numbers={numbers.map((n) => ({ id: n.id, label: n.display_phone_number ?? n.phone_number_id }))}
          templates={templates.map((t) => ({ id: t.id, label: `${t.name} (${t.language})` }))}
          endpoints={endpoints.map((e) => ({ id: e.id, label: e.url }))} />
      </Section>
      <Section title="Execuções recentes">
        <Table head={["Quando", "Fluxo", "Situação", "Registro"]} rows={runs.map((r) => [
          when(r.created_at, company.timezone), `${automations.find((a) => a.id === r.automation_id)?.name ?? "—"} v${r.version}${r.simulated ? " (simulação)" : ""}`, <Badge key="s" value={r.status} />,
          <span key="l" className="text-xs">{r.log.map((l) => (l as { result?: string }).result).filter(Boolean).join(" → ")}</span>,
        ])} />
      </Section>
    </div>
  );
}
