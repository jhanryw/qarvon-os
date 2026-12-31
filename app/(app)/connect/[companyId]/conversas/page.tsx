import Link from "next/link";
import { must } from "@/lib/connect/db";
import { windowOpen } from "@/lib/connect/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { conversationAction, replyAction } from "../../actions";
import { loadCompany } from "../../server";
import { Badge, Field, Flash, Hidden, Section, when, type Search } from "../../ui";

export default async function Inbox({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Search }) {
  const q = await searchParams;
  const { company, deps, organizationId } = await loadCompany((await params).companyId, "connect.use");
  const base = `/connect/${company.id}/conversas`;
  const numbers = await must(deps.db.from("connect_numbers").select("*").eq("company_id", company.id), "numbers");
  let list = deps.db.from("connect_conversations").select("*").eq("company_id", company.id).order("last_message_at", { ascending: false }).limit(100);
  const number = numbers.find((n) => n.id === q.numero);
  if (number) list = list.eq("number_id", number.id);
  let conversations = await must(list, "conversations");
  const term = (q.q ?? "").replace(/[^\p{L}\p{N} +]/gu, "").trim().slice(0, 60);
  const contacts = conversations.length ? await must(deps.db.from("connect_contacts").select("*").eq("company_id", company.id).in("id", conversations.map((c) => c.contact_id)), "contacts") : [];
  const contactOf = (id: string) => contacts.find((c) => c.id === id);
  if (term) conversations = conversations.filter((c) => `${contactOf(c.contact_id)?.name ?? ""} ${contactOf(c.contact_id)?.phone ?? ""} ${c.last_preview ?? ""}`.toLowerCase().includes(term.toLowerCase()));

  const current = q.c && /^[0-9a-f-]{36}$/i.test(q.c) ? (await deps.db.from("connect_conversations").select("*").eq("id", q.c).eq("company_id", company.id).maybeSingle()).data : null;
  const contact = current ? (await deps.db.from("connect_contacts").select("*").eq("id", current.contact_id).eq("company_id", company.id).maybeSingle()).data : null;
  const [messages, notes, templates, team] = current
    ? await Promise.all([
        must(deps.db.from("connect_messages").select("*").eq("company_id", company.id).eq("contact_id", current.contact_id).eq("number_id", current.number_id).order("created_at", { ascending: false }).limit(100), "messages"),
        must(deps.db.from("connect_notes").select("*").eq("company_id", company.id).eq("conversation_id", current.id).order("created_at"), "notes"),
        must(deps.db.from("connect_templates").select("*").eq("company_id", company.id).eq("status", "APPROVED").is("archived_at", null), "templates"),
        createAdminClient().from("profiles").select("id,name").eq("organization_id", organizationId).eq("active", true).in("role", ["ADMIN", "SALES"]),
      ])
    : [[], [], [], { data: [] }];
  const open = contact ? windowOpen(contact.last_inbound_at, new Date()) : false;
  const hidden = { company: company.id, back: current ? `${base}?c=${current.id}` : base, id: current?.id ?? "" };
  const quick = (op: string, label: string) => <form action={conversationAction}><Hidden {...hidden} op={op} /><Button variant="secondary" className="px-3 py-1.5 text-xs">{label}</Button></form>;
  return (
    <div className="space-y-3">
      <Flash params={q} />
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Section title="Conversas">
          <form className="mb-2 space-y-2">
            <Select name="numero" defaultValue={number?.id ?? ""} aria-label="Número"><option value="">Todos os números</option>{numbers.map((n) => <option key={n.id} value={n.id}>{n.display_phone_number ?? n.phone_number_id}</option>)}</Select>
            <div className="flex gap-2"><Input name="q" defaultValue={term} placeholder="Buscar" aria-label="Buscar conversas" /><Button variant="secondary">Filtrar</Button></div>
          </form>
          {!conversations.length && <p className="text-sm text-foreground-muted">Nenhuma conversa.</p>}
          <ul>{conversations.map((c) => (
            <li key={c.id}><Link href={`${base}?c=${c.id}`} className={`block rounded-md border-b border-border-subtle p-2 text-sm ${c.id === current?.id ? "bg-background-subtle" : "hover:bg-surface-hover"}`}>
              <span className="flex justify-between gap-2"><strong className="truncate">{contactOf(c.contact_id)?.name ?? contactOf(c.contact_id)?.phone ?? "Contato"}</strong>{c.unread > 0 && <span className="rounded-full bg-accent px-1.5 text-xs text-black">{c.unread}</span>}</span>
              <span className="block truncate text-xs text-foreground-muted">{c.last_preview}</span>
              <span className="text-xs text-foreground-muted">{when(c.last_message_at, company.timezone)}{c.labels.length ? ` · ${c.labels.join(", ")}` : ""}</span>
            </Link></li>
          ))}</ul>
        </Section>
        {!current || !contact ? <Section title="Selecione uma conversa" /> : (
          <div className="space-y-3">
            <Section title={contact.name ?? contact.phone ?? "Contato"} hint={contact.phone ?? undefined}
              actions={<Link href={`/connect/${company.id}/contatos/${contact.id}`} className="text-xs text-accent-strong underline">Ver contato</Link>}>
              <p className={`mb-2 text-xs ${open ? "text-success" : "text-warning"}`}>{open ? "Janela de 24 h aberta: pode responder com texto." : "Fora da janela de 24 h: só template aprovado."}</p>
              <div className="flex max-h-[50vh] flex-col-reverse gap-2 overflow-y-auto">
                {messages.map((m) => (
                  <div key={m.id} className={`max-w-[80%] rounded-lg p-2 text-sm ${m.direction === "OUT" ? "self-end bg-accent-subtle" : "self-start bg-background-subtle"}`}>
                    <p className="whitespace-pre-wrap">{m.body ?? m.template_name ?? `[${m.type}]`}</p>
                    <p className="mt-1 flex items-center gap-2 text-xs text-foreground-muted">{when(m.created_at, company.timezone)}{m.origin === "PHONE_APP" && " · pelo celular"}{m.origin === "AI" && " · IA"}{m.direction === "OUT" && <Badge value={m.status} />}{m.error_message}</p>
                  </div>
                ))}
              </div>
              <form action={replyAction} className="mt-3 space-y-2">
                <Hidden {...hidden} nonce={crypto.randomUUID()} />
                <Textarea name="body" rows={2} placeholder={open ? "Responder…" : "Escolha um template abaixo"} disabled={!open} aria-label="Mensagem" />
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="Ou template"><Select name="template_id" defaultValue=""><option value="">—</option>{templates.filter((t) => t.connection_id === numbers.find((n) => n.id === current.number_id)?.connection_id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
                  <Field label="Variáveis ( ; )"><Input name="variables" /></Field>
                  <Button>Enviar</Button>
                </div>
              </form>
            </Section>
            <Section title="Atendimento" hint={current.human_until && new Date(current.human_until) > new Date() ? `Humano no controle até ${when(current.human_until, company.timezone)}` : current.ai_paused ? "IA pausada neste contato" : undefined}>
              <div className="mb-3 flex flex-wrap gap-2">{quick("human", "Assumir")}{quick("bot", "Devolver à automação")}{quick("ai-off", "Pausar IA")}{quick("read", "Marcar como lida")}{quick("close", "Encerrar")}</div>
              <div className="grid gap-3 md:grid-cols-2">
                <form action={conversationAction} className="flex items-end gap-2"><Hidden {...hidden} op="assign" /><Field label="Responsável comercial" className="flex-1"><Select name="assigned_to" defaultValue={current.assigned_to ?? ""}><option value="">Ninguém</option>{(team.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field><Button variant="secondary">Salvar</Button></form>
                <form action={conversationAction} className="flex items-end gap-2"><Hidden {...hidden} op="labels" /><Field label="Etiquetas" className="flex-1"><Input name="labels" defaultValue={current.labels.join(", ")} /></Field><Button variant="secondary">Salvar</Button></form>
              </div>
              <ul className="mt-3 space-y-1">{notes.map((n) => <li key={n.id} className="rounded-md bg-warning-subtle p-2 text-sm">{n.body}<span className="block text-xs text-foreground-muted">{when(n.created_at, company.timezone)}</span></li>)}</ul>
              <form action={conversationAction} className="mt-2 flex gap-2"><Hidden {...hidden} op="note" /><Input name="body" placeholder="Observação interna (o contato não vê)" aria-label="Observação interna" /><Button variant="secondary">Anotar</Button></form>
            </Section>
          </div>
        )}
      </div>
    </div>
  );
}
