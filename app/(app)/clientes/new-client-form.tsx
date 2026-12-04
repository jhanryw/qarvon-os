"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  createClientAction,
  type ClientFormActionState,
} from "@/lib/clients/actions";
import { Button } from "@/components/ui/button";
import { ClientFormFields } from "@/app/(app)/clientes/client-form-fields";

interface NewClientFormProps {
  onSuccess: () => void;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

const initialState: ClientFormActionState = { status: "idle" };

export function NewClientForm({
  onSuccess,
  onCancel,
  onDirtyChange,
}: NewClientFormProps) {
  const [state, formAction, isPending] = useActionState(
    createClientAction,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") {
      formRef.current?.reset();
      onSuccess();
    }
  }, [state, onSuccess]);

  function handleFormChange() {
    if (!formRef.current) return;
    const formData = new FormData(formRef.current);
    const hasValue = Array.from(formData.entries()).some(
      ([, value]) => typeof value === "string" && value.trim() !== "",
    );
    onDirtyChange(hasValue);
  }

  return (
    <form ref={formRef} action={formAction} onChange={handleFormChange}>
      {state.status === "error" && state.message && (
        <p
          role="alert"
          className="mb-4 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger"
        >
          {state.message}
        </p>
      )}

      <ClientFormFields fieldErrors={state.fieldErrors} autoFocusTradeName />

      <div className="sticky bottom-0 mt-4 flex gap-2 border-t border-border bg-surface pt-4 pb-1">
        <Button type="submit" disabled={isPending} className="flex-1">
          {isPending ? "Salvando..." : "Salvar cliente"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={onCancel}
          disabled={isPending}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}
