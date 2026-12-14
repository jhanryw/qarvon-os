"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { archiveGoalAction, createGoalAction } from "@/lib/cockpit/actions";
import { GOAL_METRICS } from "@/lib/cockpit/types";

export function GoalForm({ owners }: { owners: Array<{ id: string; name: string }> }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-sm font-medium text-accent-strong">Nova meta</summary>
      <form
        className="mt-2 grid gap-2 sm:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = Object.fromEntries(new FormData(form));
          start(async () => {
            const result = await createGoalAction(data);
            setError(result.status === "error" ? result.message : undefined);
            if (result.status === "success") form.reset();
          });
        }}
      >
        <div>
          <Label htmlFor="metric">Indicador</Label>
          <Select id="metric" name="metric" required>
            {Object.entries(GOAL_METRICS).map(([key, meta]) => (
              <option key={key} value={key}>{meta.label}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="target">Valor esperado</Label>
          <Input id="target" name="target" type="number" min="0.01" step="0.01" required />
        </div>
        <div>
          <Label htmlFor="ownerProfileId">Responsável</Label>
          <Select id="ownerProfileId" name="ownerProfileId" required>
            {owners.map((owner) => (
              <option key={owner.id} value={owner.id}>{owner.name}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="startsOn">Início</Label>
          <Input id="startsOn" name="startsOn" type="date" required />
        </div>
        <div>
          <Label htmlFor="endsOn">Fim</Label>
          <Input id="endsOn" name="endsOn" type="date" required />
        </div>
        <Button type="submit" disabled={pending} className="self-end">
          {pending ? "Salvando..." : "Salvar meta"}
        </Button>
        {error && <p role="alert" className="text-sm text-danger sm:col-span-3">{error}</p>}
      </form>
    </details>
  );
}

export function ArchiveGoalButton({ id }: { id: string }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className="text-xs text-foreground-muted hover:underline"
        onClick={() =>
          start(async () => {
            const result = await archiveGoalAction(id);
            setError(result.status === "error" ? result.message : undefined);
          })
        }
      >
        Arquivar
      </button>
      {error && <span role="alert" className="ml-2 text-xs text-danger">{error}</span>}
    </>
  );
}
