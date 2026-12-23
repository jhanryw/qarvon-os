"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { EditLeadDrawer } from "@/app/(app)/crm/edit-lead-drawer";

/** `/crm?lead=<id>` abre o lead, esteja ele ou não na página/filtro atual da lista (destino dos avisos de push). */
export function LeadDeepLink() {
  const router = useRouter();
  const params = useSearchParams();
  const leadId = params.get("lead");

  function close() {
    const rest = new URLSearchParams(params);
    rest.delete("lead");
    router.replace(rest.size ? `/crm?${rest}` : "/crm", { scroll: false });
  }

  return <EditLeadDrawer leadId={leadId} onClose={close} onSuccess={() => { close(); router.refresh(); }} />;
}
