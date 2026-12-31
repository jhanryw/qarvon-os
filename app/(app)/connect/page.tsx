import Link from "next/link";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { can } from "@/lib/auth/permissions";
import { connectDb, must } from "@/lib/connect/db";
import { connectEnv } from "@/lib/connect/env";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/server";
import { createCompanyAction, emergencyAllAction } from "./actions";
import { Badge, Field, Flash, Section, Table, type Search } from "./ui";

export const metadata = { title: "Connect" };

export default async function ConnectHome({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { organizationId, profile } = await requirePageAccess("connect.use");
  const admin = can(profile.role, "connect.manage");
  const db = connectDb();
  const probe = await db.from("connect_companies").select("*").eq("organization_id", organizationId).order("name");
  if (probe.error) return <Section title="Qarvon Connect" hint="O banco ainda não tem as tabelas do Connect. Aplique a migration 20270121100000_connect_core.sql no Supabase." />;
  const companies = probe.data;
  const [connections, clients] = await Promise.all([
    must(db.from("connect_connections").select("company_id,status").eq("organization_id", organizationId), "connections"),
    admin ? (await createClient()).from("clients").select("id,trade_name").eq("organization_id", organizationId).order("trade_name") : Promise.resolve({ data: [] }),
  ]);
  const missing = connectEnv().missing;
  const used = new Set(companies.map((c) => c.client_id));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-xl font-semibold text-foreground">Connect</h1><p className="text-sm text-foreground-muted">Comunicação por WhatsApp, separada por empresa.</p></div>
        {admin && companies.length > 0 && (
          <form action={emergencyAllAction} className="flex gap-2">
            {companies.every((c) => c.emergency_stop)
              ? <><input type="hidden" name="stop" value="0" /><Button variant="secondary">Remover bloqueio geral</Button></>
              : <><input type="hidden" name="stop" value="1" /><Button variant="danger">Bloquear todos os envios</Button></>}
          </form>
        )}
      </div>
      <Flash params={params} />
      {admin && missing.length > 0 && <p className="rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning">Configuração pendente no servidor: {missing.join(", ")}.</p>}
      {!connectEnv().sendingEnabled && <p className="rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning">Envios desligados no servidor (CONNECT_SENDING_ENABLED). Nada sai para a Meta.</p>}
      <Section title="Empresas">
        <Table head={["Empresa", "Conexões", "Envios"]} empty="Nenhuma empresa cadastrada."
          rows={companies.map((c) => {
            const mine = connections.filter((x) => x.company_id === c.id && x.status !== "DISCONNECTED");
            return [
              <Link key="n" href={`/connect/${c.id}${admin ? "" : "/conversas"}`} className="font-medium text-accent-strong underline-offset-2 hover:underline">{c.name}</Link>,
              mine.length ? <span key="s" className="flex gap-1">{mine.map((x, i) => <Badge key={i} value={x.status} />)}</span> : "nenhuma",
              c.emergency_stop ? "Bloqueados" : !c.sending_enabled ? "Desativados" : c.test_mode ? "Só lista de teste" : "Ativos",
            ];
          })} />
      </Section>
      {admin && (
        <Section title="Nova empresa" hint="Vincule um cliente da agência ou informe outro nome. Começa com envios desativados e modo de teste.">
          <form action={createCompanyAction} className="flex flex-wrap items-end gap-3">
            <Field label="Cliente" className="min-w-56"><Select name="client_id" defaultValue=""><option value="">— sem vínculo —</option>{(clients.data ?? []).filter((c) => !used.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.trade_name}</option>)}</Select></Field>
            <Field label="Nome (opcional se houver cliente)" className="min-w-56"><Input name="name" maxLength={120} /></Field>
            <Button>Criar empresa</Button>
          </form>
        </Section>
      )}
    </div>
  );
}
