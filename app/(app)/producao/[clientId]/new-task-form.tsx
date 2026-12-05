"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  createProductionTaskAction,
  type ProductionTaskFormActionState,
} from "@/lib/production/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import type { ProductionStage } from "@/lib/production/queries";
import type { ProfileOption } from "@/lib/profiles/queries";

interface NewTaskFormProps {
  clientId: string;
  stages: ProductionStage[];
  profiles: ProfileOption[];
  onSuccess: () => void;
  onCancel: () => void;
}

const initialState: ProductionTaskFormActionState = { status: "idle" };

export function NewTaskForm({ clientId, stages, profiles, onSuccess, onCancel }: NewTaskFormProps) {
  const boundAction = createProductionTaskAction.bind(null, clientId);
  const [state, formAction, isPending] = useActionState(boundAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") {
      formRef.current?.reset();
      onSuccess();
    }
  }, [state, onSuccess]);

  const firstStageId = stages[0]?.id;

  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      {state.status === "error" && state.message && (
        <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
          {state.message}
        </p>
      )}

      <div>
        <Label htmlFor="title">Título</Label>
        <Input id="title" name="title" required autoFocus />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="stageId">Etapa</Label>
          <Select id="stageId" name="stageId" required defaultValue={firstStageId}>
            {stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="responsibleProfileId">Responsável</Label>
          <Select id="responsibleProfileId" name="responsibleProfileId">
            <option value="">Sem responsável</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="contentType">Tipo de conteúdo</Label>
          <Input id="contentType" name="contentType" placeholder="Reels, Carrossel..." />
        </div>
        <div>
          <Label htmlFor="priority">Prioridade</Label>
          <Select id="priority" name="priority" defaultValue="MEDIUM">
            <option value="LOW">Baixa</option>
            <option value="MEDIUM">Média</option>
            <option value="HIGH">Alta</option>
          </Select>
        </div>
      </div>

      <div>
        <Label htmlFor="description">Descrição</Label>
        <Textarea id="description" name="description" rows={2} />
      </div>

      <div>
        <Label htmlFor="script">Roteiro</Label>
        <Textarea id="script" name="script" rows={3} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <Label htmlFor="captureDate">Captação</Label>
          <Input id="captureDate" name="captureDate" type="date" />
        </div>
        <div>
          <Label htmlFor="productionDeadline">Prazo</Label>
          <Input id="productionDeadline" name="productionDeadline" type="date" />
        </div>
        <div>
          <Label htmlFor="publishDate">Publicação</Label>
          <Input id="publishDate" name="publishDate" type="date" />
        </div>
      </div>

      <div>
        <Label htmlFor="recurrenceType">Recorrência</Label>
        <Select id="recurrenceType" name="recurrenceType" defaultValue="NONE">
          <option value="NONE">Nenhuma (avulsa)</option>
          <option value="WEEKLY">Semanal</option>
          <option value="BIWEEKLY">Quinzenal</option>
          <option value="MONTHLY">Mensal</option>
        </Select>
      </div>

      <div>
        <Label htmlFor="driveLinks">Links do Google Drive (um por linha)</Label>
        <Textarea id="driveLinks" name="driveLinks" rows={2} placeholder="https://drive.google.com/..." />
      </div>

      <div className="flex gap-2 border-t border-border pt-4">
        <Button type="submit" disabled={isPending} className="flex-1">
          {isPending ? "Salvando..." : "Criar tarefa"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isPending}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
