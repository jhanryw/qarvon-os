import Link from "next/link";

export function FormsNav({ active, canManage }: { active: "forms" | "respostas"; canManage: boolean }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} className={`border-b-2 px-1 pb-2 text-sm ${on ? "border-accent font-medium text-foreground" : "border-transparent text-foreground-secondary"}`}>{label}</Link>
  );
  return (
    <div className="mb-6 flex gap-4 border-b border-border">
      {canManage && tab("/forms", "Formulários", active === "forms")}
      {tab("/forms/respostas", "Respostas", active === "respostas")}
    </div>
  );
}
