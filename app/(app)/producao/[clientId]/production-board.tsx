"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { ProductionColumn } from "@/app/(app)/producao/[clientId]/production-column";
import { NewTaskButton } from "@/app/(app)/producao/[clientId]/new-task-button";
import { TaskDrawer } from "@/app/(app)/producao/[clientId]/task-drawer";
import { moveProductionTaskAction } from "@/lib/production/actions";
import { applyOptimisticMove, findCardInBoard } from "@/lib/production/board-helpers";
import type { ProductionBoard, ProductionStage } from "@/lib/production/queries";
import type { ProfileOption } from "@/lib/profiles/queries";

interface ProductionBoardClientProps {
  clientId: string;
  board: ProductionBoard;
  stages: ProductionStage[];
  profiles: ProfileOption[];
}

export function ProductionBoardClient({
  clientId,
  board: initialBoard,
  stages,
  profiles,
}: ProductionBoardClientProps) {
  const router = useRouter();
  const [board, setBoard] = useState(initialBoard);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [, startTransition] = useTransition();

  // router.refresh() busca um `board` novo no servidor (nova tarefa criada,
  // arquivada etc.), mas o useState inicial não se resincroniza sozinho
  // com um prop novo na mesma instância do componente — sem isto, criar
  // uma tarefa só aparecia depois de um reload completo da página. Ajuste
  // de estado durante o render (padrão oficial do React) em vez de
  // useEffect, que dispararia o lint react-hooks/set-state-in-effect.
  const [prevInitialBoard, setPrevInitialBoard] = useState(initialBoard);
  if (initialBoard !== prevInitialBoard) {
    setPrevInitialBoard(initialBoard);
    setBoard(initialBoard);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
  );

  function showToast(message: string, tone: "success" | "error") {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  const moveOptions = board.columns.map((column) => ({
    id: column.stage.id,
    name: column.stage.name,
  }));

  function requestMove(taskId: string, targetStageId: string) {
    const found = findCardInBoard(board, taskId);
    if (!found || found.card.stageId === targetStageId) return;

    const snapshot = board;
    setBoard((prev) => applyOptimisticMove(prev, taskId, targetStageId));

    startTransition(async () => {
      const result = await moveProductionTaskAction({ taskId, targetStageId });
      if (result.success) {
        router.refresh();
      } else {
        setBoard(snapshot);
        showToast(result.message ?? "Falha ao mover tarefa.", "error");
      }
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over) return;
    requestMove(String(event.active.id), String(event.over.id));
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <NewTaskButton
          clientId={clientId}
          stages={stages}
          profiles={profiles}
          onSuccess={() => {
            showToast("Tarefa criada.", "success");
            router.refresh();
          }}
        />
      </div>

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-4 snap-x">
          {board.columns.map((column) => (
            <ProductionColumn
              key={column.stage.id}
              column={column}
              moveOptions={moveOptions.filter((option) => option.id !== column.stage.id)}
              onOpenTask={setOpenTaskId}
              onMoveTo={requestMove}
            />
          ))}
        </div>
      </DndContext>

      <TaskDrawer
        taskId={openTaskId}
        profiles={profiles}
        onClose={() => setOpenTaskId(null)}
        onCommentAdded={() => showToast("Comentário adicionado.", "success")}
        onArchiveChanged={() => {
          setOpenTaskId(null);
          router.refresh();
        }}
      />

      {toast && (
        <div
          role="status"
          className={
            toast.tone === "success"
              ? "fixed bottom-4 right-4 z-50 rounded-md bg-accent-strong px-4 py-2 text-sm text-accent-strong-foreground shadow-lg"
              : "fixed bottom-4 right-4 z-50 rounded-md bg-danger px-4 py-2 text-sm text-white shadow-lg"
          }
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
