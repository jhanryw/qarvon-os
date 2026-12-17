"use client";

import { useOrgToday } from "@/components/layout/org-timezone";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { TaskDrawer } from "@/app/(app)/producao/[clientId]/task-drawer";
import { moveProductionTaskDateAction } from "@/lib/production/actions";
import { getMonthGridDays, shiftYearMonth } from "@/lib/production/calendar-helpers";
import type { ProductionTaskListItem } from "@/lib/production/queries";
import type { ProfileOption } from "@/lib/profiles/queries";

interface EditorialCalendarClientProps {
  year: number;
  month: number;
  tasks: ProductionTaskListItem[];
  profiles: ProfileOption[];
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function TaskChip({ task, onOpen }: { task: ProductionTaskListItem; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id });
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 20 }
    : undefined;

  return (
    <button
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      type="button"
      onClick={onOpen}
      className={cn(
        "block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] text-accent-strong-foreground bg-accent-strong hover:bg-accent-strong-hover",
        isDragging && "opacity-50",
      )}
      title={`${task.title} — ${task.clientName ?? ""}`}
    >
      {task.title}
    </button>
  );
}

function DayCell({
  date,
  inMonth,
  isToday,
  tasks,
  recordings,
  onOpenTask,
}: {
  date: string;
  inMonth: boolean;
  isToday: boolean;
  tasks: ProductionTaskListItem[];
  recordings: ProductionTaskListItem[];
  onOpenTask: (taskId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: date });
  const dayNumber = Number(date.slice(8, 10));

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "min-h-[96px] rounded-md border border-border p-1.5",
        !inMonth && "bg-foreground-muted/5",
        isOver && "ring-2 ring-accent",
      )}
    >
      <p className={cn("mb-1 text-xs", isToday ? "font-semibold text-accent" : "text-foreground-muted")}>
        {dayNumber}
      </p>
      <div className="space-y-1">
        {recordings.map((task) => (
          // Gravação = a mesma captação da Agenda (data de captação da tarefa); editar pela Agenda/Gravações.
          <button key={`rec-${task.id}`} type="button" onClick={() => onOpenTask(task.id)} className="block w-full truncate rounded border border-dashed border-accent px-1 py-0.5 text-left text-[11px] text-accent">
            🎥 {task.title}
          </button>
        ))}
        {tasks.map((task) => (
          <TaskChip key={task.id} task={task} onOpen={() => onOpenTask(task.id)} />
        ))}
      </div>
    </div>
  );
}

export function EditorialCalendarClient({ year, month, tasks, profiles }: EditorialCalendarClientProps) {
  const orgToday = useOrgToday();
  const router = useRouter();
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
  );

  const days = getMonthGridDays(year, month, orgToday);
  const tasksByDate = new Map<string, ProductionTaskListItem[]>();
  for (const task of tasks) {
    if (!task.publishDate) continue;
    const list = tasksByDate.get(task.publishDate) ?? [];
    list.push(task);
    tasksByDate.set(task.publishDate, list);
  }

  const recordingsByDate = new Map<string, ProductionTaskListItem[]>();
  for (const task of tasks) {
    if (!task.captureDate) continue;
    const list = recordingsByDate.get(task.captureDate) ?? [];
    list.push(task);
    recordingsByDate.set(task.captureDate, list);
  }

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over) return;
    const taskId = String(event.active.id);
    const newDate = String(event.over.id);
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.publishDate === newDate) return;

    setError(null);
    moveProductionTaskDateAction(taskId, "publishDate", newDate).then((result) => {
      if (result.success) {
        router.refresh();
      } else {
        setError(result.message ?? "Falha ao reagendar.");
      }
    });
  }

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex gap-2">
          <Link href={`?mes=${shiftYearMonth(year, month, -1)}`}>
            <Button type="button" variant="secondary">
              ← Anterior
            </Button>
          </Link>
          <Link href={`?mes=${shiftYearMonth(year, month, 1)}`}>
            <Button type="button" variant="secondary">
              Próximo →
            </Button>
          </Link>
        </div>
        <p className="text-sm font-medium capitalize text-foreground">{monthLabel}</p>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((weekday) => (
            <p key={weekday} className="px-1.5 text-center text-xs font-medium text-foreground-muted">
              {weekday}
            </p>
          ))}
          {days.map((day) => (
            <DayCell
              key={day.date}
              date={day.date}
              inMonth={day.inMonth}
              isToday={day.isToday}
              tasks={tasksByDate.get(day.date) ?? []}
              recordings={recordingsByDate.get(day.date) ?? []}
              onOpenTask={setOpenTaskId}
            />
          ))}
        </div>
      </DndContext>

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
