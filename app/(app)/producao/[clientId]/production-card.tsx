"use client";

import { useDraggable } from "@dnd-kit/core";
import { cn } from "@/lib/utils/cn";
import type { ProductionBoardCard as ProductionBoardCardData } from "@/lib/production/queries";

export interface StageOption {
  id: string;
  name: string;
}

interface ProductionCardProps {
  card: ProductionBoardCardData;
  moveOptions: StageOption[];
  onOpen: (taskId: string) => void;
  onMoveTo: (taskId: string, targetStageId: string) => void;
}

const PRIORITY_LABEL: Record<ProductionBoardCardData["priority"], string> = {
  LOW: "Baixa",
  MEDIUM: "Média",
  HIGH: "Alta",
};

const PRIORITY_TONE: Record<ProductionBoardCardData["priority"], string> = {
  LOW: "bg-background-subtle text-foreground-muted",
  MEDIUM: "bg-accent-subtle text-accent",
  HIGH: "bg-warning-subtle text-warning",
};

function formatDate(value: string | null): string | null {
  if (!value) return null;
  return new Date(`${value}T00:00:00`).toLocaleDateString("pt-BR");
}

export function ProductionCard({ card, moveOptions, onOpen, onMoveTo }: ProductionCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: card.id,
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  const publishDate = formatDate(card.publishDate);
  const deadline = formatDate(card.productionDeadline);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "touch-none rounded-md border border-border bg-surface p-3 shadow-sm",
        isDragging && "z-10 opacity-50",
      )}
      {...listeners}
      {...attributes}
    >
      <button
        type="button"
        onClick={() => onOpen(card.id)}
        className="block w-full cursor-pointer text-left"
      >
        <p className="text-sm font-medium text-foreground">{card.title}</p>
        {card.contentType && (
          <p className="text-xs text-foreground-muted">{card.contentType}</p>
        )}

        <div className="mt-2 flex flex-wrap gap-1">
          <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-medium", PRIORITY_TONE[card.priority])}>
            {PRIORITY_LABEL[card.priority]}
          </span>
          {card.recurrenceType !== "NONE" && (
            <span className="rounded bg-background-subtle px-1.5 py-0.5 text-[10px] text-foreground-muted">
              Recorrente
            </span>
          )}
        </div>

        {(deadline || publishDate) && (
          <p className="mt-2 text-[11px] text-foreground-muted">
            {deadline && `Prazo: ${deadline}`}
            {deadline && publishDate && " · "}
            {publishDate && `Publicação: ${publishDate}`}
          </p>
        )}

        {card.responsibleName && (
          <p className="mt-1 text-[11px] text-foreground-muted">
            Responsável: {card.responsibleName}
          </p>
        )}
      </button>

      {moveOptions.length > 0 && (
        <div className="mt-2" onPointerDown={(event) => event.stopPropagation()}>
          <label className="block text-[11px] text-foreground-muted">
            Mover para...
            <select
              className="mt-0.5 w-full rounded border border-border bg-surface px-1.5 py-1 text-xs text-foreground-secondary"
              value=""
              onChange={(event) => {
                const target = event.target.value;
                if (target) onMoveTo(card.id, target);
                event.target.value = "";
              }}
            >
              <option value="" disabled>
                Escolher etapa
              </option>
              {moveOptions.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
