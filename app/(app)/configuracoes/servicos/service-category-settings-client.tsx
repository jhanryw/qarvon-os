"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { setServiceTypeDefaultCategoryAction } from "@/lib/clients/actions";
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

  return (
    <Card>
      {error && <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <ul className="space-y-2">
        {serviceTypes.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-4 text-sm">
            <span className="text-foreground">
              {s.name}
              {!s.active && <span className="ml-2 text-xs text-foreground-muted">(inativo)</span>}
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
