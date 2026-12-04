"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  updateClientAction,
  type ClientFormActionState,
} from "@/lib/clients/actions";
import { Button } from "@/components/ui/button";
import {
  ClientFormFields,
  type ClientFormDefaultValues,
} from "@/app/(app)/clientes/client-form-fields";
import type { Client } from "@/lib/clients/queries";

interface EditClientFormProps {
  client: Client;
  onSuccess: () => void;
  onCancel: () => void;
}

const initialState: ClientFormActionState = { status: "idle" };

function clientToDefaultValues(client: Client): ClientFormDefaultValues {
  return {
    tradeName: client.trade_name,
    legalName: client.legal_name,
    taxId: client.tax_id,
    segment: client.segment,
    address: client.address,
    whatsapp: client.whatsapp,
    email: client.email,
    instagram: client.instagram,
    website: client.website,
    status: client.status,
    relationshipStartedAt: client.relationship_started_at,
    briefing: client.briefing,
    notes: client.notes,
  };
}

export function EditClientForm({
  client,
  onSuccess,
  onCancel,
}: EditClientFormProps) {
  const boundAction = updateClientAction.bind(null, client.id);
  const [state, formAction, isPending] = useActionState(
    boundAction,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") onSuccess();
  }, [state, onSuccess]);

  return (
    <form ref={formRef} action={formAction}>
      {state.status === "error" && state.message && (
        <p
          role="alert"
          className="mb-4 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger"
        >
          {state.message}
        </p>
      )}

      <ClientFormFields
        defaultValues={clientToDefaultValues(client)}
        fieldErrors={state.fieldErrors}
      />

      <div className="sticky bottom-0 mt-4 flex gap-2 border-t border-border bg-surface pt-4 pb-1">
        <Button type="submit" disabled={isPending} className="flex-1">
          {isPending ? "Salvando..." : "Salvar alterações"}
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
