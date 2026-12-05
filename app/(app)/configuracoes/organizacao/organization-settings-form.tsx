"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateOrganizationSettingsAction } from "@/app/(app)/configuracoes/organizacao/actions";
import type { Organization } from "@/lib/organizations/mutations";

interface OrganizationSettingsFormProps {
  organization: Organization;
  canEdit: boolean;
}

// Nome fantasia (campo `name`) não é editável aqui — mesmo dado já
// exibido na sidebar (app/(app)/layout.tsx); evitamos duas fontes de
// edição para o mesmo campo sem necessidade real neste momento.
export function OrganizationSettingsForm({ organization, canEdit }: OrganizationSettingsFormProps) {
  const router = useRouter();
  const [legalName, setLegalName] = useState(organization.legal_name ?? "");
  const [taxId, setTaxId] = useState(organization.tax_id ?? "");
  const [address, setAddress] = useState(organization.address ?? "");
  const [phone, setPhone] = useState(organization.phone ?? "");
  const [email, setEmail] = useState(organization.email ?? "");
  const [logoUrl, setLogoUrl] = useState(organization.logo_url ?? "");
  const [timezone, setTimezone] = useState(organization.timezone);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    startTransition(async () => {
      const result = await updateOrganizationSettingsAction({
        legalName: legalName.trim() || null,
        taxId: taxId.trim() || null,
        address: address.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        logoUrl: logoUrl.trim() || null,
        timezone: timezone.trim(),
      });

      if (result.success) {
        setSuccess("Configurações da organização salvas.");
        router.refresh();
      } else {
        setError(result.message ?? "Falha ao salvar.");
      }
    });
  }

  return (
    <Card>
      <form onSubmit={handleSubmit}>
        <h2 className="mb-1 text-base font-semibold text-foreground">Dados da organização</h2>
        <p className="mb-4 text-sm text-foreground-secondary">
          Nome fantasia: <strong>{organization.name}</strong>. Estes dados são usados nos modelos de
          contrato (CONTRATADA) e na identificação da Qarvon dentro do sistema.
        </p>

        {!canEdit && (
          <p role="status" className="mb-4 rounded-md bg-surface-hover px-3 py-2 text-sm text-foreground-secondary">
            Só administradores podem editar estes dados.
          </p>
        )}
        {error && (
          <p role="alert" className="mb-4 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="mb-4 rounded-md bg-success-subtle px-3 py-2 text-sm text-success">
            {success}
          </p>
        )}

        <fieldset disabled={!canEdit || isPending} className="space-y-4">
          <div>
            <Label htmlFor="org-legal-name">Razão social</Label>
            <Input id="org-legal-name" value={legalName} onChange={(e) => setLegalName(e.target.value)} />
          </div>

          <div>
            <Label htmlFor="org-tax-id">CNPJ</Label>
            <Input id="org-tax-id" value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder="00.000.000/0000-00" />
          </div>

          <div>
            <Label htmlFor="org-address">Endereço</Label>
            <Input id="org-address" value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>

          <div>
            <Label htmlFor="org-phone">Telefone</Label>
            <Input id="org-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>

          <div>
            <Label htmlFor="org-email">E-mail</Label>
            <Input id="org-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>

          <div>
            <Label htmlFor="org-logo-url">Logo (URL)</Label>
            <Input id="org-logo-url" type="url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://..." />
            <p className="mt-1 text-xs text-foreground-muted">
              Ainda não é usado em nenhum documento gerado pelo sistema — reservado para uso futuro.
            </p>
          </div>

          <div>
            <Label htmlFor="org-timezone">Fuso horário</Label>
            <Input id="org-timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="America/Sao_Paulo" />
          </div>
        </fieldset>

        {canEdit && (
          <Button type="submit" disabled={isPending} className="mt-4">
            {isPending ? "Salvando..." : "Salvar"}
          </Button>
        )}
      </form>
    </Card>
  );
}
