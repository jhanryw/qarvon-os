// Parse dos query params da listagem de clientes. Mesmo padrão de
// lib/leads/search-params.ts: cada campo validado/com fallback
// independente — uma page inválida não descarta um search válido.

export type RawSearchParams = Record<string, string | string[] | undefined>;

export interface ParsedClientListParams {
  search?: string;
  page: number;
  status?: "ACTIVE" | "PAUSED" | "CHURNED";
  archived?: boolean;
}

function getFirst(raw: RawSearchParams, key: string): string | undefined {
  const value = raw[key];
  return Array.isArray(value) ? value[0] : value;
}

function parsePage(raw?: string): number {
  if (!raw) return 1;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 ? value : 1;
}

function parseSearch(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

function parseStatus(
  raw?: string,
): "ACTIVE" | "PAUSED" | "CHURNED" | undefined {
  return raw === "ACTIVE" || raw === "PAUSED" || raw === "CHURNED"
    ? raw
    : undefined;
}

export function parseClientListSearchParams(
  raw: RawSearchParams,
): ParsedClientListParams {
  return {
    search: parseSearch(getFirst(raw, "search")),
    page: parsePage(getFirst(raw, "page")),
    status: parseStatus(getFirst(raw, "status")),
    archived: getFirst(raw, "status") === "ARCHIVED" ? true : undefined,
  };
}
