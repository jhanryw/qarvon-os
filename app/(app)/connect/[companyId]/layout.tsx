import Link from "next/link";
import { can } from "@/lib/auth/permissions";
import { emergencyAction } from "../actions";
import { loadCompany } from "../server";
import { CompanyNav } from "../nav";
import { Button } from "@/components/ui/button";

export default async function CompanyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ companyId: string }> }) {
  const { company, profile } = await loadCompany((await params).companyId, "connect.use");
  const admin = can(profile.role, "connect.manage");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><Link href="/connect" className="text-xs text-foreground-muted hover:underline">Connect</Link><h1 className="text-xl font-semibold text-foreground">{company.name}</h1></div>
        {admin && (
          <form action={emergencyAction} className="flex items-center gap-2">
            <input type="hidden" name="company" value={company.id} /><input type="hidden" name="back" value={`/connect/${company.id}`} />
            <input type="hidden" name="stop" value={company.emergency_stop ? "0" : "1"} />
            {company.emergency_stop && <span className="text-sm font-medium text-danger">Envios bloqueados</span>}
            <Button variant={company.emergency_stop ? "secondary" : "danger"}>{company.emergency_stop ? "Liberar envios" : "Bloquear envios"}</Button>
          </form>
        )}
      </div>
      <CompanyNav companyId={company.id} admin={admin} />
      {children}
    </div>
  );
}
