"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { TaskDrawer } from "@/app/(app)/producao/[clientId]/task-drawer";
import type { ProductionTaskListItem } from "@/lib/production/queries";
import type { ProfileOption } from "@/lib/profiles/queries";

interface RecordingAgendaClientProps {
  tasks: ProductionTaskListItem[];
  profiles: ProfileOption[];
}

function formatDay(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  });
}

export function RecordingAgendaClient({ tasks, profiles }: RecordingAgendaClientProps) {
  const router = useRouter();
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);

  const byDate = new Map<string, ProductionTaskListItem[]>();
  for (const task of tasks) {
    const key = task.captureDate!;
    const list = byDate.get(key) ?? [];
    list.push(task);
    byDate.set(key, list);
  }
  const dates = [...byDate.keys()].sort();

  return (
    <div className="space-y-4">
      {dates.length === 0 ? (
        <Card>
          <p className="text-sm text-foreground-muted">Nenhuma captação agendada.</p>
        </Card>
      ) : (
        dates.map((date) => (
          <Card key={date} className="p-4">
            <p className="mb-2 text-sm font-medium capitalize text-foreground">{formatDay(date)}</p>
            <ul className="space-y-2">
              {byDate.get(date)!.map((task) => (
                <li key={task.id}>
                  <button
                    type="button"
                    onClick={() => setOpenTaskId(task.id)}
                    className="flex w-full items-center justify-between rounded-md border border-border px-3 py-2 text-left hover:border-accent"
                  >
                    <span className="text-sm text-foreground">{task.title}</span>
                    <span className="text-xs text-foreground-muted">
                      {task.clientName ?? "—"} · {task.responsibleName ?? "Sem responsável"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}

      <TaskDrawer
        taskId={openTaskId}
        profiles={profiles}
        onClose={() => setOpenTaskId(null)}
        onCommentAdded={() => router.refresh()}
        onArchiveChanged={() => {
          setOpenTaskId(null);
          router.refresh();
        }}
      />
    </div>
  );
}
