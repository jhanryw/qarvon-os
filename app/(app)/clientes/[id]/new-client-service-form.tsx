"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  createClientServiceAction,
  type ClientFormActionState,
} from "@/lib/clients/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import type { ServiceType } from "@/lib/clients/queries";

interface NewClientServiceFormProps {
  clientId: string;
  serviceTypes: ServiceType[];
  onSuccess: () => void;
  onCancel: () => void;
}

const initialState: ClientFormActionState = { status: "idle" };

// Serviço contratado = entidade relacional própria (client_services), não
// um enum em clients — um cliente pode ter múltiplos serviços com
// condições diferentes (docs/specs/02-clients.md §2).
export function NewClientServiceForm({
  clientId,
  serviceTypes,
  onSuccess,
  onCancel,
}: NewClientServiceFormProps) {
  const boundAction = createClientServiceAction.bind(null, clientId);
  const [state, formAction, isPending] = useActionState(
    boundAction,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") {
      formRef.current?.reset();
      onSuccess();
    }
  }, [state, onSuccess]);

  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      {state.status === "error" && state.message && (
        <p
          role="alert"
          className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger"
        >
          {state.message}
        </p>
      )}

      <div>
        <Label htmlFor="serviceTypeId">Serviço</Label>
        <Select
          id="serviceTypeId"
          name="serviceTypeId"
          required
          autoFocus
          onChange={(e) => {
            // Sugestão inicial do catálogo; o valor negociado continua editável e não altera o catálogo.
            const type = serviceTypes.find((t) => t.id === e.target.value);
            const amount = document.getElementById("amount") as HTMLInputElement | null;
            const billing = document.getElementById("billingType") as HTMLSelectElement | null;
            if (type?.default_price != null && amount) amount.value = String(type.default_price);
            if (type?.billing_type && billing) billing.value = type.billing_type;
          }}
        >
          <option value="">Selecione</option>
          {serviceTypes.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
        </Select>
      </div>

      <div>
        <Label htmlFor="contractingModel">Forma de contratação</Label>
        <Input id="contractingModel" name="contractingModel" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="billingType">Cobrança</Label>
          <Select id="billingType" name="billingType" required>
            <option value="RECURRING">Recorrente</option>
            <option value="ONE_TIME">Pagamento único</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="amount">Valor (R$)</Label>
          <Input
            id="amount"
            name="amount"
            type="number"
            step="0.01"
            min="0"
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="recurrence">Periodicidade</Label>
          <Input id="recurrence" name="recurrence" placeholder="Mensal" />
        </div>
        <div>
          <Label htmlFor="dueDay">Vencimento (dia)</Label>
          <Input id="dueDay" name="dueDay" type="number" min="1" max="31" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="startsAt">Início da vigência</Label>
          <Input id="startsAt" name="startsAt" type="date" />
        </div>
        <div>
          <Label htmlFor="endsAt">Fim da vigência</Label>
          <Input id="endsAt" name="endsAt" type="date" />
        </div>
      </div>

      <div className="flex gap-2 border-t border-border pt-4">
        <Button type="submit" disabled={isPending} className="flex-1">
          {isPending ? "Salvando..." : "Adicionar serviço"}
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
