"use client";

import { useDroppable } from "@dnd-kit/core";
import { cn } from "@/lib/utils/cn";
import { ProductionCard, type StageOption } from "@/app/(app)/producao/[clientId]/production-card";
import type { ProductionBoardColumn as ProductionBoardColumnData } from "@/lib/production/queries";

interface ProductionColumnProps {
  column: ProductionBoardColumnData;
  moveOptions: StageOption[];
  onOpenTask: (taskId: string) => void;
  onMoveTo: (taskId: string, targetStageId: string) => void;
}

export function ProductionColumn({
  column,
  moveOptions,
  onOpenTask,
  onMoveTo,
}: ProductionColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: column.stage.id });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-72 shrink-0 snap-start flex-col rounded-lg border bg-background-subtle sm:w-80",
        isOver ? "border-accent" : "border-border",
      )}
    >
      <div className="border-b border-border px-3 py-3">
        <h2 className="text-sm font-semibold text-foreground">{column.stage.name}</h2>
        <p className="mt-1 text-xs text-foreground-muted">
          {column.taskCount} tarefa{column.taskCount === 1 ? "" : "s"}
        </p>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-2">
        {column.cards.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-foreground-muted">
            Nenhuma tarefa nesta etapa.
          </p>
        ) : (
          column.cards.map((card) => (
            <ProductionCard
              key={card.id}
              card={card}
              moveOptions={moveOptions}
              onOpen={onOpenTask}
              onMoveTo={onMoveTo}
            />
          ))
        )}
      </div>
    </div>
  );
}
