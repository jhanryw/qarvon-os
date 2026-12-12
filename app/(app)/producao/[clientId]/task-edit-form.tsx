"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  updateProductionTaskAction,
  type ProductionTaskFormActionState,
} from "@/lib/production/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import type { ProductionTask } from "@/lib/production/queries";
import type { ProfileOption } from "@/lib/profiles/queries";

interface TaskEditFormProps {
  task: ProductionTask;
  profiles: ProfileOption[];
  onSuccess: () => void;
  onCancel: () => void;
}

const initialState: ProductionTaskFormActionState = { status: "idle" };

export function TaskEditForm({ task, profiles, onSuccess, onCancel }: TaskEditFormProps) {
  const boundAction = updateProductionTaskAction.bind(null, task.id, task.client_id);
  const [state, formAction, isPending] = useActionState(boundAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") onSuccess();
  }, [state, onSuccess]);

  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      {state.status === "error" && state.message && (
        <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
          {state.message}
        </p>
      )}

      <div>
        <Label htmlFor="edit-title">Título</Label>
        <Input id="edit-title" name="title" defaultValue={task.title} required autoFocus />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="edit-responsibleProfileId">Responsável</Label>
          <Select
            id="edit-responsibleProfileId"
            name="responsibleProfileId"
            defaultValue={task.responsible_profile_id ?? ""}
          >
            <option value="">Sem responsável</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="edit-priority">Prioridade</Label>
          <Select id="edit-priority" name="priority" defaultValue={task.priority}>
            <option value="LOW">Baixa</option>
            <option value="MEDIUM">Média</option>
            <option value="HIGH">Alta</option>
          </Select>
        </div>
      </div>

      <div>
        <Label htmlFor="edit-contentType">Tipo de conteúdo</Label>
        <Input
          id="edit-contentType"
          name="contentType"
          defaultValue={task.content_type ?? ""}
          placeholder="Reels, Carrossel..."
        />
      </div>

      <div>
        <Label htmlFor="edit-description">Descrição</Label>
        <Textarea id="edit-description" name="description" rows={2} defaultValue={task.description ?? ""} />
      </div>

      <div>
        <Label htmlFor="edit-script">Roteiro</Label>
        <Textarea id="edit-script" name="script" rows={8} defaultValue={task.script ?? ""} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <Label htmlFor="edit-captureDate">Captação</Label>
          <Input id="edit-captureDate" name="captureDate" type="date" defaultValue={task.capture_date ?? ""} />
        </div>
        <div>
          <Label htmlFor="edit-productionDeadline">Prazo</Label>
          <Input
            id="edit-productionDeadline"
            name="productionDeadline"
            type="date"
            defaultValue={task.production_deadline ?? ""}
          />
        </div>
        <div>
          <Label htmlFor="edit-publishDate">Publicação</Label>
          <Input id="edit-publishDate" name="publishDate" type="date" defaultValue={task.publish_date ?? ""} />
        </div>
      </div>

      <div>
        <Label htmlFor="edit-recurrenceType">Recorrência</Label>
        <Select id="edit-recurrenceType" name="recurrenceType" defaultValue={task.recurrence_type}>
          <option value="NONE">Nenhuma (avulsa)</option>
          <option value="WEEKLY">Semanal</option>
          <option value="BIWEEKLY">Quinzenal</option>
          <option value="MONTHLY">Mensal</option>
        </Select>
      </div>

      <div>
        <Label htmlFor="edit-driveLinks">Links do Google Drive (um por linha)</Label>
        <Textarea
          id="edit-driveLinks"
          name="driveLinks"
          rows={2}
          defaultValue={task.drive_links.join("\n")}
          placeholder="https://drive.google.com/..."
        />
      </div>

      <div className="flex gap-2 border-t border-border pt-4">
        <Button type="submit" disabled={isPending} className="flex-1">
          {isPending ? "Salvando..." : "Salvar alterações"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isPending}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
