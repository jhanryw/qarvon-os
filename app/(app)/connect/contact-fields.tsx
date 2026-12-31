import { Input } from "@/components/ui/input";
import type { Contact } from "@/lib/connect/types";
import { Field } from "./ui";

export function ContactFields({ c }: { c?: Contact }) {
  return (
    <>
      <Field label="Nome"><Input name="name" defaultValue={c?.name ?? ""} /></Field>
      <Field label="Status do cliente"><Input name="relationship_status" defaultValue={c?.relationship_status ?? ""} /></Field>
      <Field label="Tags (separadas por vírgula)"><Input name="tags" defaultValue={c?.tags.join(", ") ?? ""} /></Field>
      <Field label="Nascimento"><Input type="date" name="birth_date" defaultValue={c?.birth_date ?? ""} /></Field>
      <Field label="Data de adesão"><Input type="date" name="joined_at" defaultValue={c?.joined_at ?? ""} /></Field>
      <Field label="Vencimento"><Input type="date" name="due_at" defaultValue={c?.due_at ?? ""} /></Field>
      <Field label="Unidade"><Input name="unit" defaultValue={c?.unit ?? ""} /></Field>
      <Field label="Regional"><Input name="region" defaultValue={c?.region ?? ""} /></Field>
      <Field label="Consultor"><Input name="consultant" defaultValue={c?.consultant ?? ""} /></Field>
    </>
  );
}
