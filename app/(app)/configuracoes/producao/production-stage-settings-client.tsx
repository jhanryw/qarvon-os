"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils/cn";
import {
  createProductionStageAction,
  updateProductionStageAction,
  reorderProductionStagesAction,
  deleteProductionStageAction,
} from "@/lib/production/actions";
import type { ProductionStage } from "@/lib/production/queries";

interface ProductionStageSettingsClientProps {
  initialStages: ProductionStage[];
}

interface DeleteState {
  stage: ProductionStage;
  reassignToStageId: string;
}

function SortableStageRow({
  stage,
  onRename,
  onToggleActive,
  onDelete,
  isPending,
}: {
  stage: ProductionStage;
  onRename: (stageId: string, name: string) => void;
  onToggleActive: (stageId: string, active: boolean) => void;
  onDelete: (stage: ProductionStage) => void;
  isPending: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: stage.id,
  });
  const [name, setName] = useState(stage.name);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2",
        isDragging && "opacity-50",
        !stage.active && "opacity-60",
      )}
    >
      <button
        type="button"
        className="cursor-grab touch-none px-1 text-foreground-muted active:cursor-grabbing"
        aria-label="Reordenar"
        {...attributes}
        {...listeners}
      >
        ⠿
      </button>

      <Input
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (name.trim() && name.trim() !== stage.name) onRename(stage.id, name.trim());
        }}
        className="flex-1"
        disabled={isPending}
      />

      {!stage.active && (
        <span className="whitespace-nowrap rounded bg-foreground-muted/10 px-1.5 py-0.5 text-[10px] font-medium text-foreground-muted">
          Desativada
        </span>
      )}

      <Button
        type="button"
        variant="secondary"
        onClick={() => onToggleActive(stage.id, !stage.active)}
        disabled={isPending}
      >
        {stage.active ? "Desativar" : "Ativar"}
      </Button>

      <Button
        type="button"
        variant="ghost"
        onClick={() => onDelete(stage)}
        disabled={isPending}
        className="text-danger hover:bg-danger-subtle"
      >
        Excluir
      </Button>
    </div>
  );
}

export function ProductionStageSettingsClient({ initialStages }: ProductionStageSettingsClientProps) {
  const router = useRouter();
  const [stages, setStages] = useState(initialStages);
  const [newStageName, setNewStageName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [deleteState, setDeleteState] = useState<DeleteState | null>(null);
  const [isPending, startTransition] = useTransition();

  // router.refresh() busca `initialStages` novos no servidor, mas o
  // useState inicial não se resincroniza sozinho com um prop novo na
  // mesma instância do componente — sem isto, criar uma etapa parecia
  // não ter efeito até um reload completo da página. Ajuste de estado
  // durante o render (padrão oficial do React para este caso) em vez de
  // useEffect, que dispararia o lint react-hooks/set-state-in-effect.
  const [prevInitialStages, setPrevInitialStages] = useState(initialStages);
  if (initialStages !== prevInitialStages) {
    setPrevInitialStages(initialStages);
    setStages(initialStages);
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const ordered = [...stages].sort((a, b) => a.position - b.position);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => setToast(null), 4000);
  }

  function handleCreate() {
    const name = newStageName.trim();
    if (!name) return;
    setError(null);

    startTransition(async () => {
      const formData = new FormData();
      formData.set("name", name);
      const result = await createProductionStageAction({ status: "idle" }, formData);
      if (result.status === "success") {
        setNewStageName("");
        router.refresh();
      } else {
        setError(result.message ?? "Falha ao criar etapa.");
      }
    });
  }

  function handleRename(stageId: string, name: string) {
    setError(null);
    startTransition(async () => {
      const result = await updateProductionStageAction(stageId, { name, active: null });
      if (result.success) {
        setStages((prev) => prev.map((stage) => (stage.id === stageId ? { ...stage, name } : stage)));
      } else {
        setError(result.message ?? "Falha ao renomear etapa.");
      }
      router.refresh();
    });
  }

  function handleToggleActive(stageId: string, active: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await updateProductionStageAction(stageId, { name: null, active });
      if (result.success) {
        setStages((prev) => prev.map((stage) => (stage.id === stageId ? { ...stage, active } : stage)));
        showToast(active ? "Etapa ativada." : "Etapa desativada.");
      } else {
        setError(result.message ?? "Falha ao atualizar etapa.");
      }
      router.refresh();
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;

    const active = ordered.filter((stage) => stage.active);
    const oldIndex = active.findIndex((stage) => stage.id === event.active.id);
    const newIndex = active.findIndex((stage) => stage.id === event.over!.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(active, oldIndex, newIndex);
    const previousStages = stages;

    setStages((prev) =>
      prev.map((stage) => {
        const newPosition = reordered.findIndex((item) => item.id === stage.id);
        return newPosition === -1 ? stage : { ...stage, position: newPosition };
      }),
    );

    startTransition(async () => {
      const result = await reorderProductionStagesAction(reordered.map((stage) => stage.id));
      if (result.success) {
        router.refresh();
      } else {
        setStages(previousStages);
        setError(result.message ?? "Falha ao reordenar etapas.");
      }
    });
  }

  function handleDeleteClick(stage: ProductionStage) {
    setError(null);
    setDeleteState({ stage, reassignToStageId: "" });
  }

  function runDelete(stageId: string, reassignToStageId: string | null) {
    startTransition(async () => {
      const result = await deleteProductionStageAction(stageId, reassignToStageId);
      if (result.success) {
        setStages((prev) => prev.filter((stage) => stage.id !== stageId));
        setDeleteState(null);
        showToast("Etapa excluída.");
        router.refresh();
        return;
      }
      if (result.code === "REASSIGN_STAGE_REQUIRED") {
        setDeleteState((prev) => (prev ? prev : { stage: stages.find((s) => s.id === stageId)!, reassignToStageId: "" }));
        setError(result.message ?? "Esta etapa tem tarefas. Escolha o destino.");
        return;
      }
      setError(result.message ?? "Falha ao excluir etapa.");
    });
  }

  const activeStages = ordered.filter((stage) => stage.active);
  const inactiveStages = ordered.filter((stage) => !stage.active);

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <SortableContext items={activeStages.map((stage) => stage.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {activeStages.map((stage) => (
              <SortableStageRow
                key={stage.id}
                stage={stage}
                onRename={handleRename}
                onToggleActive={handleToggleActive}
                onDelete={handleDeleteClick}
                isPending={isPending}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <div className="flex gap-2 rounded-md border border-dashed border-border p-2">
        <Input
          placeholder="Nome da nova etapa (ex.: Revisão do cliente)"
          value={newStageName}
          onChange={(event) => setNewStageName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              handleCreate();
            }
          }}
        />
        <Button type="button" onClick={handleCreate} disabled={isPending || !newStageName.trim()}>
          Adicionar etapa
        </Button>
      </div>

      {inactiveStages.length > 0 && (
        <div className="space-y-2 border-t border-border pt-4">
          <p className="text-xs font-medium text-foreground-muted">Desativadas</p>
          {inactiveStages.map((stage) => (
            <div
              key={stage.id}
              className="flex items-center justify-between rounded-md border border-border bg-foreground-muted/5 px-3 py-2 opacity-70"
            >
              <span className="text-sm text-foreground-secondary">{stage.name}</span>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => handleToggleActive(stage.id, true)}>
                  Ativar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => handleDeleteClick(stage)}
                  className="text-danger hover:bg-danger-subtle"
                >
                  Excluir
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {deleteState && (
        <div className="rounded-md border border-warning/40 bg-warning-subtle p-4">
          <p className="mb-3 text-sm text-foreground-secondary">
            Excluir a etapa <strong>{deleteState.stage.name}</strong>. Se ela tiver
            tarefas, escolha para qual etapa elas devem ir — nenhuma tarefa será
            apagada.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={deleteState.reassignToStageId}
              onChange={(event) =>
                setDeleteState((prev) => (prev ? { ...prev, reassignToStageId: event.target.value } : prev))
              }
              className="max-w-xs"
            >
              <option value="">Selecione a etapa de destino (se necessário)</option>
              {ordered
                .filter((stage) => stage.active && stage.id !== deleteState.stage.id)
                .map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name}
                  </option>
                ))}
            </Select>
            <Button
              type="button"
              disabled={isPending}
              onClick={() => runDelete(deleteState.stage.id, deleteState.reassignToStageId || null)}
            >
              Confirmar exclusão
            </Button>
            <Button type="button" variant="secondary" onClick={() => setDeleteState(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed bottom-4 right-4 z-50 rounded-md bg-accent-strong px-4 py-2 text-sm text-accent-strong-foreground shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
