"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { EditClientForm } from "@/app/(app)/clientes/[id]/edit-client-form";
import type { Client } from "@/lib/clients/queries";

export function EditClientButton({ client }: { client: Client }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  function handleSuccess() {
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Editar
      </Button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Editar cliente"
      >
        <EditClientForm
          client={client}
          onSuccess={handleSuccess}
          onCancel={() => setOpen(false)}
        />
      </Sheet>
    </>
  );
}
