"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function RefreshButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <Button type="button" variant="secondary" disabled={isPending} onClick={() => startTransition(() => router.refresh())}>
      {isPending ? "Consultando..." : "Atualizar status"}
    </Button>
  );
}
