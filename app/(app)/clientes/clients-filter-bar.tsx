"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

const SEARCH_DEBOUNCE_MS = 300;

// Mesmo padrão de LeadsFilterBar (app/(app)/crm/leads-filter-bar.tsx),
// com escopo reduzido (busca + status): filtros discretos
// (docs/DESIGN_SYSTEM.md §1).
export function ClientsFilterBar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [searchValue, setSearchValue] = useState(
    searchParams.get("search") ?? "",
  );
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  function updateParams(next: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.set("page", "1");
    router.replace(`${pathname}?${params.toString()}`);
  }

  function handleSearchChange(value: string) {
    setSearchValue(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateParams({ search: value.trim() || null });
    }, SEARCH_DEBOUNCE_MS);
  }

  return (
    <div className="mb-4 flex flex-wrap gap-2">
      <Input
        placeholder="Buscar por nome ou razão social"
        value={searchValue}
        onChange={(event) => handleSearchChange(event.target.value)}
        className="max-w-xs"
      />
      <Select
        value={searchParams.get("status") ?? ""}
        onChange={(event) =>
          updateParams({ status: event.target.value || null })
        }
        className="w-auto"
      >
        <option value="">Todos os status</option>
        <option value="ACTIVE">Ativo</option>
        <option value="PAUSED">Pausado</option>
        <option value="CHURNED">Encerrado</option>
        <option value="ARCHIVED">Arquivados</option>
      </Select>
    </div>
  );
}
