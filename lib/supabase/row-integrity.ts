import { AppError } from "@/lib/errors";

// Auditoria de performance (fase 3 e fase 4, frente A): o PostgREST pode
// ser configurado com `db-max-rows`, que corta o corpo da resposta no
// limite configurado e devolve HTTP 200 normalmente — sem erro — quando
// uma consulta sem paginação excede esse limite. Comprovado empiricamente
// na fase 3 contra um PostgREST real: uma consulta de 9.180 linhas com
// `db-max-rows=1000` retorna exatamente 1.000 linhas, `Content-Range:
// 0-999/*`, sem nenhum sinal de erro.
//
// `count: "exact"` no `.select()` devolve a contagem REAL de linhas via
// o header `Content-Range`, que não é afetado por `db-max-rows` — por
// isso `count` pode ser maior que `data.length` exatamente quando a
// resposta foi truncada. Esta função centraliza a verificação para toda
// consulta de INDICADOR (não de listagem paginada) que não pode aceitar
// dados incompletos silenciosamente (CLAUDE.md §7).
//
// Não usar para listagens paginadas pela UI (ali um limite de página é
// esperado, não um truncamento acidental).
export function assertRowsNotTruncated(
  data: unknown[],
  count: number | null,
  label: string,
): void {
  if (count !== null && data.length < count) {
    throw new AppError(
      "DATABASE_ERROR",
      `${label} truncado pelo PostgREST (${data.length} de ${count} linhas) — verifique db-max-rows na configuração do EasyPanel.`,
    );
  }
}
