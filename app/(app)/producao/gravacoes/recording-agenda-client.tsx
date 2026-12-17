"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { scheduleRecordingAction } from "@/lib/scheduling/actions";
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

function ScheduleForm({ task, profiles, onDone }: { task: ProductionTaskListItem; profiles: ProfileOption[]; onDone: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function submit(formData: FormData) {
    setPending(true);
    setMsg(null);
    const result = await scheduleRecordingAction({
      productionTaskId: task.id,
      date: formData.get("date"),
      startTime: formData.get("start"),
      endTime: formData.get("end"),
      location: formData.get("location") || null,
      ownerProfileId: formData.get("owner") || null,
      attendeeProfileIds: formData.getAll("attendees"),
      notes: formData.get("notes") || null,
    });
    setPending(false);
    if (result.status === "error") { setMsg(result.message ?? "Erro ao agendar."); return; }
    if (result.notice) window.alert(result.notice);
    onDone();
  }
  return (
    <form action={submit} className="mt-2 grid gap-2 rounded-md border border-border p-3 text-sm sm:grid-cols-2">
      <label className="text-xs">Data<input name="date" type="date" required defaultValue={task.captureDate ?? ""} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1" /></label>
      <label className="text-xs">Local<input name="location" className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1" /></label>
      <label className="text-xs">Início<input name="start" type="time" required defaultValue="09:00" className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1" /></label>
      <label className="text-xs">Fim<input name="end" type="time" required defaultValue="12:00" className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1" /></label>
      <label className="text-xs">Responsável<select name="owner" defaultValue={task.responsibleProfileId ?? ""} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1"><option value="">Sem responsável</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <fieldset className="text-xs"><legend>Participantes (sem e-mail obrigatório)</legend><div className="mt-1 flex flex-wrap gap-2">{profiles.map((p) => <label key={p.id} className="flex items-center gap-1"><input type="checkbox" name="attendees" value={p.id} />{p.name}</label>)}</div></fieldset>
      <label className="text-xs sm:col-span-2">Observações<input name="notes" className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1" /></label>
      {msg && <p role="alert" className="text-xs text-danger sm:col-span-2">{msg}</p>}
      <div className="flex gap-2 sm:col-span-2"><button disabled={pending} className="rounded-md bg-accent px-3 py-1 text-white" type="submit">Salvar na Agenda</button><button type="button" onClick={onDone} className="rounded-md border border-border px-3 py-1">Cancelar</button></div>
    </form>
  );
}

export function RecordingAgendaClient({ tasks, profiles }: RecordingAgendaClientProps) {
  const router = useRouter();
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [schedulingId, setSchedulingId] = useState<string | null>(null);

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
                  <button type="button" onClick={() => setSchedulingId(schedulingId === task.id ? null : task.id)} className="mt-1 text-xs text-accent hover:underline">
                    Definir horário, local e participantes (vai para a Agenda)
                  </button>
                  {schedulingId === task.id && <ScheduleForm task={task} profiles={profiles} onDone={() => { setSchedulingId(null); router.refresh(); }} />}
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
