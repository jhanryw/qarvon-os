"use client";

import { useRouter } from "next/navigation";
import type { ProfileOption } from "@/lib/profiles/queries";
import type { Client } from "@/lib/clients/queries";

interface AgendaFiltersProps {
  profiles: ProfileOption[];
  clients: Client[];
  currentParams: Record<string, string | undefined>;
}

const VIEWS: { value: string; label: string }[] = [
  { value: "day", label: "Dia" },
  { value: "week", label: "Semana" },
  { value: "month", label: "Mês" },
];

const TYPES: { value: string; label: string }[] = [
  { value: "MEETING", label: "Reuniões" },
  { value: "CAPTURE", label: "Gravações" },
  { value: "DEADLINE", label: "Entregas" },
];

export function AgendaFilters({ profiles, clients, currentParams }: AgendaFiltersProps) {
  const router = useRouter();

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(currentParams as Record<string, string>);
    if (value) params.set(key, value);
    else params.delete(key);
    router.push(`/agenda?${params.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-md border border-neutral-200 bg-white p-0.5">
        {VIEWS.map((v) => (
          <button
            key={v.value}
            type="button"
            onClick={() => updateParam("view", v.value)}
            className={`rounded px-3 py-1 text-xs font-medium ${
              (currentParams.view ?? "month") === v.value ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      <select
        className="rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-700"
        value={currentParams.profileId ?? ""}
        onChange={(e) => updateParam("profileId", e.target.value)}
      >
        <option value="">Todos os integrantes</option>
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>

      <select
        className="rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-700"
        value={currentParams.clientId ?? ""}
        onChange={(e) => updateParam("clientId", e.target.value)}
      >
        <option value="">Todos os clientes</option>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.trade_name}
          </option>
        ))}
      </select>

      <select
        className="rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-xs text-neutral-700"
        value={currentParams.type ?? ""}
        onChange={(e) => updateParam("type", e.target.value)}
      >
        <option value="">Todos os tipos</option>
        {TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>
    </div>
  );
}
