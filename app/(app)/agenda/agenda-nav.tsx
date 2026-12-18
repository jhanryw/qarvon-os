import Link from "next/link";

export function AgendaNav({ active, canManage }: { active: "agenda" | "tipos" | "agendamentos"; canManage: boolean }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} className={`border-b-2 px-1 pb-2 text-sm ${on ? "border-accent font-medium text-foreground" : "border-transparent text-foreground-secondary"}`}>{label}</Link>
  );
  return (
    <div className="mb-6 flex gap-4 border-b border-border">
      {tab("/agenda", "Agenda", active === "agenda")}
      {tab("/agenda/agendamentos", "Agendamentos online", active === "agendamentos")}
      {canManage && tab("/agenda/tipos", "Tipos de agendamento", active === "tipos")}
    </div>
  );
}
