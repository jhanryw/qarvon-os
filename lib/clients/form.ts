// Transforma o FormData bruto dos formulários de cliente no shape aceito
// pelos schemas de lib/clients/schemas.ts. Puro e testável — mesmo padrão
// de lib/leads/form.ts.

const KNOWN_STATUSES = new Set(["ACTIVE", "PAUSED", "CHURNED"]);
const KNOWN_BILLING_TYPES = new Set(["ONE_TIME", "RECURRING"]);

function getTrimmedString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function getNumber(formData: FormData, key: string): number | undefined {
  const raw = formData.get(key);
  if (typeof raw !== "string" || raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export function parseCreateClientFormData(
  formData: FormData,
): Record<string, unknown> {
  const status = formData.get("status");
  return {
    tradeName: getTrimmedString(formData, "tradeName"),
    legalName: getTrimmedString(formData, "legalName"),
    taxId: getTrimmedString(formData, "taxId"),
    segment: getTrimmedString(formData, "segment"),
    address: getTrimmedString(formData, "address"),
    whatsapp: getTrimmedString(formData, "whatsapp"),
    email: getTrimmedString(formData, "email"),
    instagram: getTrimmedString(formData, "instagram"),
    website: getTrimmedString(formData, "website"),
    status:
      typeof status === "string" && KNOWN_STATUSES.has(status)
        ? status
        : undefined,
    relationshipStartedAt: getTrimmedString(formData, "relationshipStartedAt"),
    briefing: getTrimmedString(formData, "briefing"),
    notes: getTrimmedString(formData, "notes"),
  };
}

export function parseCreateClientServiceFormData(
  formData: FormData,
): Record<string, unknown> {
  const billingType = formData.get("billingType");
  return {
    serviceTypeId: getTrimmedString(formData, "serviceTypeId"),
    contractingModel: getTrimmedString(formData, "contractingModel"),
    billingType:
      typeof billingType === "string" && KNOWN_BILLING_TYPES.has(billingType)
        ? billingType
        : undefined,
    amount: getNumber(formData, "amount"),
    recurrence: getTrimmedString(formData, "recurrence"),
    dueDay: getNumber(formData, "dueDay"),
    startsAt: getTrimmedString(formData, "startsAt"),
    endsAt: getTrimmedString(formData, "endsAt"),
  };
}
