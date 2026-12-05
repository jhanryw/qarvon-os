// Mesmo padrão de lib/clients/form.ts: transforma FormData bruto no shape
// aceito por lib/production/schemas.ts.

const KNOWN_PRIORITIES = new Set(["LOW", "MEDIUM", "HIGH"]);
const KNOWN_RECURRENCES = new Set(["NONE", "WEEKLY", "BIWEEKLY", "MONTHLY"]);

function getTrimmedString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

// Um link do Google Drive por linha — mesma convenção usada no cadastro
// de cliente (drive_links), sem exigir um campo repetível dinâmico na UI.
function getDriveLinks(formData: FormData, key: string): string[] {
  const raw = formData.get(key);
  if (typeof raw !== "string") return [];
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function parseCreateProductionTaskFormData(
  formData: FormData,
): Record<string, unknown> {
  const priority = formData.get("priority");
  const recurrenceType = formData.get("recurrenceType");
  return {
    clientId: getTrimmedString(formData, "clientId"),
    stageId: getTrimmedString(formData, "stageId"),
    responsibleProfileId: getTrimmedString(formData, "responsibleProfileId"),
    title: getTrimmedString(formData, "title"),
    description: getTrimmedString(formData, "description"),
    script: getTrimmedString(formData, "script"),
    contentType: getTrimmedString(formData, "contentType"),
    priority:
      typeof priority === "string" && KNOWN_PRIORITIES.has(priority)
        ? priority
        : undefined,
    productionDeadline: getTrimmedString(formData, "productionDeadline"),
    captureDate: getTrimmedString(formData, "captureDate"),
    publishDate: getTrimmedString(formData, "publishDate"),
    driveLinks: getDriveLinks(formData, "driveLinks"),
    recurrenceType:
      typeof recurrenceType === "string" && KNOWN_RECURRENCES.has(recurrenceType)
        ? recurrenceType
        : undefined,
  };
}

// Edição: mesmos campos da criação, exceto clientId/stageId (etapa só
// muda pela RPC move_production_task_to_stage, CLAUDE.md §9). Campo em
// branco = não altera (não há forma de limpar um campo opcional por este
// formulário além de reescrevê-lo).
export function parseUpdateProductionTaskFormData(
  formData: FormData,
): Record<string, unknown> {
  const priority = formData.get("priority");
  const recurrenceType = formData.get("recurrenceType");
  return {
    responsibleProfileId: getTrimmedString(formData, "responsibleProfileId") ?? null,
    title: getTrimmedString(formData, "title"),
    description: getTrimmedString(formData, "description") ?? null,
    script: getTrimmedString(formData, "script") ?? null,
    contentType: getTrimmedString(formData, "contentType") ?? null,
    priority:
      typeof priority === "string" && KNOWN_PRIORITIES.has(priority)
        ? priority
        : undefined,
    productionDeadline: getTrimmedString(formData, "productionDeadline") ?? null,
    captureDate: getTrimmedString(formData, "captureDate") ?? null,
    publishDate: getTrimmedString(formData, "publishDate") ?? null,
    driveLinks: getDriveLinks(formData, "driveLinks"),
    recurrenceType:
      typeof recurrenceType === "string" && KNOWN_RECURRENCES.has(recurrenceType)
        ? recurrenceType
        : undefined,
  };
}

export function parseAddProductionTaskCommentFormData(
  formData: FormData,
): Record<string, unknown> {
  return {
    body: getTrimmedString(formData, "body"),
  };
}
