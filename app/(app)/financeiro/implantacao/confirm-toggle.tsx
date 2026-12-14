"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setChecklistAction } from "@/lib/finance/entry-actions";

export function ConfirmToggle({ item, done }: { item: string; done: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex items-center gap-2">
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
      <Button type="button" variant={done ? "ghost" : "secondary"} disabled={pending} onClick={() =>
        startTransition(async () => {
          const result = await setChecklistAction(item, !done);
          if (result.status === "error") setError(result.message ?? "Falha.");
          else router.refresh();
        })
      }>
        {done ? "Desfazer revisão" : "Marcar como revisado"}
      </Button>
    </div>
  );
}
