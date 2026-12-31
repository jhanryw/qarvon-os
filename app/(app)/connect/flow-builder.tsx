"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Definition, Step } from "@/lib/connect/automations";
import { STEP_TYPES, TRIGGERS, type Group } from "@/lib/connect/catalog";
import { saveAutomationAction } from "./actions";
import { GroupEditor } from "./rule-builder";
import { Field } from "./ui";

type Option = { id: string; label: string };
const rules = (): Group => ({ op: "AND", rules: [{ field: "tags", op: "contains", value: "" }] });

export function FlowBuilder({ companyId, numbers, templates, endpoints, initial }: {
  companyId: string; numbers: Option[]; templates: Option[]; endpoints: Option[]; initial?: { id?: string; name: string; definition?: Definition };
}) {
  const def = initial?.definition;
  const [name, setName] = useState(initial?.name ?? "");
  const [trigger, setTrigger] = useState<Definition["trigger"]>(def?.trigger ?? { type: "contact.created", days: 0, time: "09:00", weekdays: [0, 1, 2, 3, 4, 5, 6] });
  const [filter, setFilter] = useState<Group | undefined>(def?.filter);
  const [steps, setSteps] = useState<Step[]>(def?.steps ?? [{ type: "wait", minutes: 5 }]);
  const put = (i: number, s: Step) => setSteps((list) => list.map((x, n) => (n === i ? s : x)));
  const create = (type: Step["type"]): Step => {
    const send = { numberId: numbers[0]?.id ?? "", templateId: templates[0]?.id ?? "", variables: { body: [], buttonParams: [] } };
    const map: Record<Step["type"], Step> = {
      wait: { type: "wait", minutes: 60 }, condition: { type: "condition", filter: rules() }, send_template: { type: "send_template", ...send },
      send_text: { type: "send_text", numberId: send.numberId, body: "" }, add_tag: { type: "add_tag", tag: "" }, remove_tag: { type: "remove_tag", tag: "" },
      update_field: { type: "update_field", field: "relationship_status", value: "" }, notify_team: { type: "notify_team", message: "" },
      webhook: { type: "webhook", endpointId: endpoints[0]?.id ?? "" }, handoff: { type: "handoff" }, end: { type: "end" },
    };
    return map[type];
  };
  const pick = (label: string, value: string, options: Option[], onChange: (v: string) => void) => (
    <Field label={label}><Select value={value} onChange={(e) => onChange(e.target.value)}><option value="">Selecione</option>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</Select></Field>
  );
  const dated = ["birthday", "join_date", "due_date", "inactivity", "schedule"].includes(trigger.type);
  return (
    <form action={saveAutomationAction} className="space-y-3">
      <input type="hidden" name="company" value={companyId} /><input type="hidden" name="back" value={`/connect/${companyId}/automacoes`} />
      <input type="hidden" name="id" value={initial?.id ?? ""} />
      <input type="hidden" name="definition" value={JSON.stringify({ trigger, ...(filter ? { filter } : {}), steps })} />
      <Field label="Nome do fluxo"><Input name="name" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
      <fieldset className="flex flex-wrap items-end gap-3 rounded-md border border-border-subtle p-3">
        <legend className="px-1 text-xs font-semibold">1. Quando</legend>
        <Field label="Gatilho" className="min-w-56"><Select value={trigger.type} onChange={(e) => setTrigger({ ...trigger, type: e.target.value as Definition["trigger"]["type"] })}>{Object.entries(TRIGGERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        {["join_date", "due_date", "inactivity"].includes(trigger.type) && <Field label={trigger.type === "due_date" ? "Dias antes" : trigger.type === "inactivity" ? "Dias sem comprar" : "Dias depois"}><Input type="number" value={trigger.days} onChange={(e) => setTrigger({ ...trigger, days: Number(e.target.value) })} /></Field>}
        {trigger.type === "webhook" && <Field label="Nome do evento"><Input value={trigger.event ?? ""} onChange={(e) => setTrigger({ ...trigger, event: e.target.value })} /></Field>}
        {dated && <Field label="Horário"><Input type="time" value={trigger.time} onChange={(e) => setTrigger({ ...trigger, time: e.target.value })} /></Field>}
        {trigger.type === "schedule" && <div className="flex gap-2 text-sm">{["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => <label key={i} className="flex items-center gap-1"><input type="checkbox" checked={trigger.weekdays.includes(i)} onChange={(e) => setTrigger({ ...trigger, weekdays: e.target.checked ? [...trigger.weekdays, i] : trigger.weekdays.filter((x) => x !== i) })} />{d}</label>)}</div>}
      </fieldset>
      <fieldset className="space-y-2 rounded-md border border-border-subtle p-3">
        <legend className="px-1 text-xs font-semibold">2. Para quem</legend>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!filter} onChange={(e) => setFilter(e.target.checked ? rules() : undefined)} /> Filtrar contatos</label>
        {filter && <GroupEditor group={filter} onChange={setFilter} />}
      </fieldset>
      <fieldset className="space-y-2 rounded-md border border-border-subtle p-3">
        <legend className="px-1 text-xs font-semibold">3. O que fazer, em ordem</legend>
        {steps.map((s, i) => (
          <div key={i} className="flex flex-wrap items-end gap-2 border-b border-border-subtle pb-2">
            <span className="pb-2 text-sm text-foreground-muted">{i + 1}.</span>
            <Field label="Ação" className="min-w-52"><Select value={s.type} onChange={(e) => put(i, create(e.target.value as Step["type"]))}>{Object.entries(STEP_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            {s.type === "wait" && <Field label="Minutos (1440 = 1 dia)"><Input type="number" min={1} value={s.minutes} onChange={(e) => put(i, { ...s, minutes: Number(e.target.value) })} /></Field>}
            {s.type === "condition" && <div className="basis-full"><GroupEditor group={s.filter} onChange={(filter) => put(i, { ...s, filter })} /></div>}
            {s.type === "send_template" && <>{pick("Número", s.numberId, numbers, (numberId) => put(i, { ...s, numberId }))}{pick("Template", s.templateId, templates, (templateId) => put(i, { ...s, templateId }))}
              <Field label="Variáveis (uma por linha)"><Textarea rows={2} value={s.variables.body.join("\n")} onChange={(e) => put(i, { ...s, variables: { ...s.variables, body: e.target.value.split("\n") } })} /></Field></>}
            {s.type === "send_text" && <>{pick("Número", s.numberId, numbers, (numberId) => put(i, { ...s, numberId }))}<Field label="Texto (só na janela de 24 h)" className="min-w-72"><Textarea rows={2} value={s.body} onChange={(e) => put(i, { ...s, body: e.target.value })} /></Field></>}
            {(s.type === "add_tag" || s.type === "remove_tag") && <Field label="Tag"><Input value={s.tag} onChange={(e) => put(i, { ...s, tag: e.target.value })} /></Field>}
            {s.type === "update_field" && <><Field label="Campo (relationship_status ou custom.x)"><Input value={s.field} onChange={(e) => put(i, { ...s, field: e.target.value })} /></Field><Field label="Novo valor"><Input value={s.value} onChange={(e) => put(i, { ...s, value: e.target.value })} /></Field></>}
            {s.type === "notify_team" && <Field label="Aviso" className="min-w-72"><Input value={s.message} onChange={(e) => put(i, { ...s, message: e.target.value })} /></Field>}
            {s.type === "webhook" && pick("Destino", s.endpointId, endpoints, (endpointId) => put(i, { ...s, endpointId }))}
            <Button type="button" variant="ghost" disabled={i === 0} onClick={() => setSteps((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} aria-label="Subir passo">↑</Button>
            <Button type="button" variant="ghost" onClick={() => setSteps((l) => l.filter((_, n) => n !== i))}>Remover</Button>
          </div>
        ))}
        <Button type="button" variant="secondary" onClick={() => setSteps((l) => [...l, create("wait")])}>Adicionar passo</Button>
      </fieldset>
      <Button disabled={!steps.length}>Salvar desativado</Button>
    </form>
  );
}
