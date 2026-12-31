"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { OPERATORS, SEGMENT_FIELDS, type Group, type Rule } from "@/lib/connect/catalog";

const blank = (): Rule => ({ field: "tags", op: "contains", value: "" });
const isGroup = (r: Rule | Group): r is Group => "rules" in r;

export function GroupEditor({ group, onChange, depth = 0 }: { group: Group; onChange: (g: Group) => void; depth?: number }) {
  const put = (i: number, r: Rule | Group | null) => onChange({ ...group, rules: r ? group.rules.map((x, n) => (n === i ? r : x)) : group.rules.filter((_, n) => n !== i) });
  return (
    <div className="space-y-2 rounded-md border border-border-subtle p-3">
      <Select aria-label="Combinação" value={group.op} onChange={(e) => onChange({ ...group, op: e.target.value as "AND" | "OR" })} className="w-auto">
        <option value="AND">Todas as condições (E)</option><option value="OR">Qualquer condição (OU)</option>
      </Select>
      {group.rules.map((r, i) => isGroup(r) ? (
        <div key={i}><GroupEditor group={r} depth={depth + 1} onChange={(g) => put(i, g)} /><button type="button" className="text-xs text-danger underline" onClick={() => put(i, null)}>Remover grupo</button></div>
      ) : (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <Select aria-label="Campo" className="w-56" value={r.field.startsWith("custom.") ? "custom" : r.field} onChange={(e) => put(i, { ...r, field: e.target.value === "custom" ? "custom.campo" : e.target.value })}>
            {Object.entries(SEGMENT_FIELDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="custom">Campo personalizado</option>
          </Select>
          {r.field.startsWith("custom.") && <Input aria-label="Nome do campo" className="w-32" value={r.field.slice(7)} onChange={(e) => put(i, { ...r, field: `custom.${e.target.value.replace(/\W/g, "")}` })} />}
          <Select aria-label="Operador" className="w-40" value={r.op} onChange={(e) => put(i, { ...r, op: e.target.value as Rule["op"] })}>{Object.entries(OPERATORS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          {r.op !== "empty" && r.op !== "not_empty" && <Input aria-label="Valor" className="w-44" value={String(r.value ?? "")} onChange={(e) => put(i, { ...r, value: e.target.value })} />}
          <button type="button" className="text-xs text-danger underline" onClick={() => put(i, null)}>Remover</button>
        </div>
      ))}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={() => onChange({ ...group, rules: [...group.rules, blank()] })}>Adicionar condição</Button>
        {depth < 2 && <Button type="button" variant="ghost" onClick={() => onChange({ ...group, rules: [...group.rules, { op: "OR", rules: [blank()] }] })}>Adicionar grupo</Button>}
      </div>
    </div>
  );
}

export function RuleField({ name, initial }: { name: string; initial?: Group }) {
  const [group, setGroup] = useState<Group>(initial ?? { op: "AND", rules: [blank()] });
  return <><input type="hidden" name={name} value={JSON.stringify(group)} /><GroupEditor group={group} onChange={setGroup} /></>;
}
