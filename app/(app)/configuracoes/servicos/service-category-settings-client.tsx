"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { setServiceTypeDefaultCategoryAction, setServiceTypePricingAction } from "@/lib/clients/actions";
import type { ServiceType } from "@/lib/clients/queries";
import type { FinancialCategory } from "@/lib/finance/queries";

export function ServiceCategorySettingsClient({
  initialServiceTypes,
  categories,
}: {
  initialServiceTypes: ServiceType[];
  categories: FinancialCategory[];
}) {
  const [serviceTypes, setServiceTypes] = useState(initialServiceTypes);
  const [error, setError] = useState<string | null>(null);

  async function handleChange(serviceTypeId: string, categoryId: string) {
    setError(null);
    const result = await setServiceTypeDefaultCategoryAction(serviceTypeId, categoryId || null);
    if (result.status === "success" && result.serviceType) {
      setServiceTypes((prev) => prev.map((s) => (s.id === serviceTypeId ? result.serviceType! : s)));
    } else {
      setError(result.message ?? "Falha ao salvar.");
    }
  }

  async function savePricing(s: ServiceType, price: string, billing: string) {
    setError(null);
    const parsed = price.trim() === "" ? null : Number(price.replace(",", "."));
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) { setError("Preço padrão inválido."); return; }
    const result = await setServiceTypePricingAction({ serviceTypeId: s.id, defaultPrice: parsed, billingType: billing, description: s.description ?? null });
    if (result.status === "success" && result.serviceType) setServiceTypes((prev) => prev.map((x) => (x.id === s.id ? result.serviceType! : x)));
    else setError(result.message ?? "Falha ao salvar.");
  }

  return (
    <Card>
      <p className="mb-3 text-xs text-foreground-muted">O preço padrão é só a sugestão inicial: cada contrato/serviço do cliente guarda o valor negociado, e alterá-lo aqui não muda nada já contratado.</p>
      {error && <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <ul className="space-y-2">
        {serviceTypes.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-foreground">
              {s.name}
              {!s.active && <span className="ml-2 text-xs text-foreground-muted">(inativo)</span>}
            </span>
            <span className="flex items-center gap-2">
              <input
                aria-label={`Preço padrão de ${s.name}`}
                inputMode="decimal"
                defaultValue={s.default_price ?? ""}
                placeholder="Preço padrão (R$)"
                onBlur={(e) => savePricing(s, e.target.value, s.billing_type ?? "RECURRING")}
                className="w-36 rounded-md border border-border bg-surface px-2 py-1"
              />
              <Select value={s.billing_type ?? "RECURRING"} onChange={(e) => savePricing(s, String(s.default_price ?? ""), e.target.value)} className="w-32">
                <option value="RECURRING">Recorrente</option>
                <option value="ONE_TIME">Pontual</option>
              </Select>
            </span>
            <Select
              value={s.default_financial_category_id ?? ""}
              onChange={(e) => handleChange(s.id, e.target.value)}
              className="w-64"
            >
              <option value="">Sem categoria padrão</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </li>
        ))}
      </ul>
    </Card>
  );
}
