"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function PeriodFilterForm({ from, to }: { from: string; to: string }) {
  const router = useRouter();
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);

  function apply() {
    router.push(`/crm/dashboard?from=${draftFrom}&to=${draftTo}`);
  }

  return (
    <div className="flex items-end gap-2">
      <div>
        <label className="mb-1 block text-xs text-neutral-500">De</label>
        <Input type="date" value={draftFrom} onChange={(event) => setDraftFrom(event.target.value)} />
      </div>
      <div>
        <label className="mb-1 block text-xs text-neutral-500">Até</label>
        <Input type="date" value={draftTo} onChange={(event) => setDraftTo(event.target.value)} />
      </div>
      <Button type="button" variant="secondary" onClick={apply}>
        Aplicar
      </Button>
    </div>
  );
}
