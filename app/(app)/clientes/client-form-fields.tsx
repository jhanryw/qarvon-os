"use client";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

export interface ClientFormDefaultValues {
  tradeName?: string;
  legalName?: string | null;
  taxId?: string | null;
  segment?: string | null;
  address?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  instagram?: string | null;
  website?: string | null;
  status?: "ACTIVE" | "PAUSED" | "CHURNED" | null;
  relationshipStartedAt?: string | null;
  briefing?: string | null;
  notes?: string | null;
}

interface ClientFormFieldsProps {
  defaultValues?: ClientFormDefaultValues;
  fieldErrors?: Record<string, string>;
  autoFocusTradeName?: boolean;
}

// Campos do cadastro/edição de cliente, compartilhados entre criação e
// edição — mesmo padrão de LeadFormFields (app/(app)/crm/lead-form-fields.tsx).
// Só tradeName é obrigatório (docs/VISION.md §4 — cadastro rápido).
export function ClientFormFields({
  defaultValues,
  fieldErrors,
  autoFocusTradeName,
}: ClientFormFieldsProps) {
  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="tradeName">Nome fantasia</Label>
        <Input
          id="tradeName"
          name="tradeName"
          required
          autoFocus={autoFocusTradeName}
          defaultValue={defaultValues?.tradeName}
        />
        {fieldErrors?.tradeName && (
          <p className="mt-1 text-xs text-danger">{fieldErrors.tradeName}</p>
        )}
      </div>

      <div>
        <Label htmlFor="legalName">Razão social</Label>
        <Input
          id="legalName"
          name="legalName"
          defaultValue={defaultValues?.legalName ?? undefined}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="taxId">CPF/CNPJ</Label>
          <Input
            id="taxId"
            name="taxId"
            defaultValue={defaultValues?.taxId ?? undefined}
          />
        </div>
        <div>
          <Label htmlFor="segment">Segmento</Label>
          <Input
            id="segment"
            name="segment"
            defaultValue={defaultValues?.segment ?? undefined}
          />
        </div>
      </div>

      <div>
        <Label htmlFor="whatsapp">WhatsApp</Label>
        <Input
          id="whatsapp"
          name="whatsapp"
          type="tel"
          placeholder="(84) 99999-9999"
          autoComplete="tel"
          defaultValue={defaultValues?.whatsapp ?? undefined}
        />
      </div>

      <div>
        <Label htmlFor="email">E-mail</Label>
        <Input
          id="email"
          name="email"
          type="email"
          defaultValue={defaultValues?.email ?? undefined}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="instagram">Instagram</Label>
          <Input
            id="instagram"
            name="instagram"
            placeholder="@empresa"
            defaultValue={defaultValues?.instagram ?? undefined}
          />
        </div>
        <div>
          <Label htmlFor="website">Site</Label>
          <Input
            id="website"
            name="website"
            placeholder="empresa.com.br"
            defaultValue={defaultValues?.website ?? undefined}
          />
        </div>
      </div>

      <div>
        <Label htmlFor="address">Endereço</Label>
        <Input
          id="address"
          name="address"
          defaultValue={defaultValues?.address ?? undefined}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="status">Status</Label>
          <Select
            id="status"
            name="status"
            defaultValue={defaultValues?.status ?? "ACTIVE"}
          >
            <option value="ACTIVE">Ativo</option>
            <option value="PAUSED">Pausado</option>
            <option value="CHURNED">Encerrado</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="relationshipStartedAt">Início do relacionamento</Label>
          <Input
            id="relationshipStartedAt"
            name="relationshipStartedAt"
            type="date"
            defaultValue={defaultValues?.relationshipStartedAt ?? undefined}
          />
        </div>
      </div>

      <div>
        <Label htmlFor="briefing">Briefing</Label>
        <Textarea
          id="briefing"
          name="briefing"
          rows={3}
          defaultValue={defaultValues?.briefing ?? undefined}
        />
      </div>

      <div>
        <Label htmlFor="notes">Observações</Label>
        <Textarea
          id="notes"
          name="notes"
          rows={2}
          defaultValue={defaultValues?.notes ?? undefined}
        />
      </div>
    </div>
  );
}
