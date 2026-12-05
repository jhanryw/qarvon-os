"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { NewTaskForm } from "@/app/(app)/producao/[clientId]/new-task-form";
import type { ProductionStage } from "@/lib/production/queries";
import type { ProfileOption } from "@/lib/profiles/queries";

interface NewTaskButtonProps {
  clientId: string;
  stages: ProductionStage[];
  profiles: ProfileOption[];
  onSuccess: () => void;
}

export function NewTaskButton({ clientId, stages, profiles, onSuccess }: NewTaskButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        Nova tarefa
      </Button>

      <Sheet open={open} onClose={() => setOpen(false)} title="Nova tarefa de produção">
        <NewTaskForm
          clientId={clientId}
          stages={stages}
          profiles={profiles}
          onSuccess={() => {
            setOpen(false);
            onSuccess();
          }}
          onCancel={() => setOpen(false)}
        />
      </Sheet>
    </>
  );
}
