// Helpers puros da aba "Roteiros" (/producao/[clientId]/roteiros). Nenhum
// acesso a banco: o conteúdo vive em production_tasks (campo `script`) e é
// compartilhado com Kanban e calendário — esta aba só lê e exporta.
import { addDays } from "@/lib/meta-marketing/dates";

export interface ScriptStageRef {
  id: string;
  name: string;
  position: number;
}

export interface ScriptItem {
  id: string;
  title: string;
  description: string | null;
  script: string | null;
  contentType: string | null;
  publishDate: string | null;
  stageId: string;
  stageName: string | null;
}

export function hasScript(item: Pick<ScriptItem, "script">): boolean {
  return (item.script ?? "").trim().length > 0;
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

// Status padrão = "Ideia" e "A fazer", localizados pelo nome real das
// etapas (production_stages.name é livre). Se a organização não tem
// etapas com esses nomes, NÃO escolhemos uma etapa arbitrária: todos os
// status ficam marcados e a UI informa (isFallback).
export function pickDefaultStageIds(stages: ScriptStageRef[]): { ids: string[]; isFallback: boolean } {
  const wanted = new Set(["ideia", "a fazer"]);
  const matched = stages.filter((s) => wanted.has(normalize(s.name))).map((s) => s.id);
  if (matched.length > 0) return { ids: matched, isFallback: false };
  return { ids: stages.map((s) => s.id), isFallback: true };
}

// Limites de exportação (memória da VPS): quantidade e volume de texto.
export const MAX_EXPORT_ITEMS = 100;
export const MAX_EXPORT_CHARS = 400_000;

export function exportSizeChars(items: Pick<ScriptItem, "title" | "description" | "script">[]): number {
  return items.reduce((t, i) => t + i.title.length + (i.description?.length ?? 0) + (i.script?.length ?? 0), 0);
}

// Mês atual / próximo mês (inclusivo) a partir do "hoje" já resolvido no
// fuso da organização (YYYY-MM-DD).
export function monthRange(today: string, offset: 0 | 1): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + offset, 1));
  const next = new Date(Date.UTC(y, m + offset, 1));
  const from = first.toISOString().slice(0, 10);
  const to = addDays(next.toISOString().slice(0, 10), -1);
  return { from, to };
}

export function isIsoDate(value: string | undefined | null): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function formatBrDate(value: string | null): string {
  if (!value) return "Sem data";
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}

// Cronológico por data de publicação (sem data por último), título como
// desempate estável.
export function sortScriptItems<T extends Pick<ScriptItem, "publishDate" | "title">>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.publishDate && b.publishDate && a.publishDate !== b.publishDate) {
      return a.publishDate < b.publishDate ? -1 : 1;
    }
    if (a.publishDate && !b.publishDate) return -1;
    if (!a.publishDate && b.publishDate) return 1;
    return a.title.localeCompare(b.title, "pt-BR");
  });
}

export function filterScriptItems(
  items: ScriptItem[],
  filters: { stageIds: string[]; contentType: string },
): ScriptItem[] {
  const stages = new Set(filters.stageIds);
  return items.filter(
    (item) =>
      stages.has(item.stageId) &&
      (filters.contentType === "" || (item.contentType ?? "") === filters.contentType),
  );
}

// Nome do arquivo: roteiros-{cliente}-{data-inicial}-{data-final}.pdf
export function buildScriptsFileName(clientName: string, from: string, to: string): string {
  const slug = normalize(clientName)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `roteiros-${slug || "cliente"}-${from}-${to}.pdf`;
}

// Helvetica (fonte padrão do PDF, sem embutir arquivos de fonte — mantém
// o Docker enxuto) cobre Latin-1 + pontuação tipográfica comum; todo o
// português cabe. Demais caracteres (emojis etc.) são removidos para não
// corromper a página; quebras de linha são preservadas.
export function sanitizeForPdf(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ ]/g, " ")
    .replace(/[^\n\t\x20-\x7E¡-ÿ–—‘’“”•…]/gu, "");
}
