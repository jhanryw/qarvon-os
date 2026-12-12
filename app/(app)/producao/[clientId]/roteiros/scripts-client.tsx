"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  filterScriptItems,
  formatBrDate,
  hasScript,
  monthRange,
  pickDefaultStageIds,
  type ScriptItem,
  type ScriptStageRef,
} from "@/lib/production/scripts";

interface ScriptsClientProps {
  clientId: string;
  today: string;
  from: string;
  to: string;
  items: ScriptItem[];
  stages: ScriptStageRef[];
}

export function ScriptsClient({ clientId, today, from, to, items, stages }: ScriptsClientProps) {
  const router = useRouter();
  const [isNavigating, startNavigation] = useTransition();
  const [fromValue, setFromValue] = useState(from);
  const [toValue, setToValue] = useState(to);
  const [stageIds, setStageIds] = useState<string[]>(() => pickDefaultStageIds(stages).ids);
  const isFallback = useMemo(() => pickDefaultStageIds(stages).isFallback, [stages]);
  const [contentType, setContentType] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const contentTypes = useMemo(
    () => [...new Set(items.map((i) => i.contentType).filter((v): v is string => !!v))].sort(),
    [items],
  );
  const visible = useMemo(
    () => filterScriptItems(items, { stageIds, contentType }),
    [items, stageIds, contentType],
  );
  // Seleção só vale para itens atualmente visíveis (mudar filtro nunca
  // exporta algo que o usuário não está vendo).
  const selectedVisible = visible.filter((i) => selected.has(i.id));
  const allSelected = visible.length > 0 && selectedVisible.length === visible.length;

  function applyPeriod(nextFrom: string, nextTo: string) {
    setFromValue(nextFrom);
    setToValue(nextTo);
    setSelected(new Set());
    startNavigation(() => router.push(`/producao/${clientId}/roteiros?de=${nextFrom}&ate=${nextTo}`));
  }

  function toggle(set: Set<string>, id: string): Set<string> {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }

  async function exportPdf() {
    setExporting(true);
    setExportError(null);
    try {
      const response = await fetch(`/api/producao/${clientId}/roteiros/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedVisible.map((i) => i.id), from, to }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? "Falha ao gerar o PDF.");
      }
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "roteiros.pdf";
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Falha ao gerar o PDF.");
    } finally {
      setExporting(false);
    }
  }

  const periodDirty = fromValue !== from || toValue !== to;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="roteiros-from">Data inicial</Label>
            <Input id="roteiros-from" type="date" value={fromValue} onChange={(e) => setFromValue(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="roteiros-to">Data final</Label>
            <Input id="roteiros-to" type="date" value={toValue} onChange={(e) => setToValue(e.target.value)} />
          </div>
          <Button
            type="button"
            variant="secondary"
            disabled={!periodDirty || !fromValue || !toValue || isNavigating}
            onClick={() => applyPeriod(fromValue, toValue)}
          >
            Aplicar período
          </Button>
          <Button type="button" variant="ghost" onClick={() => { const r = monthRange(today, 0); applyPeriod(r.from, r.to); }}>
            Mês atual
          </Button>
          <Button type="button" variant="ghost" onClick={() => { const r = monthRange(today, 1); applyPeriod(r.from, r.to); }}>
            Próximo mês
          </Button>
          {contentTypes.length > 0 && (
            <div>
              <Label htmlFor="roteiros-type">Tipo de conteúdo</Label>
              <Select id="roteiros-type" value={contentType} onChange={(e) => setContentType(e.target.value)}>
                <option value="">Todos</option>
                {contentTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>

        <fieldset className="mt-4">
          <legend className="mb-1 text-xs font-medium text-foreground-secondary">Status</legend>
          <p className="mb-2 text-xs text-foreground-muted">
            {isFallback
              ? "Nenhuma etapa chamada \"Ideia\" ou \"A fazer\" foi encontrada: todos os status estão selecionados. Ajuste conforme necessário."
              : "Filtro inicial: etapas \"Ideia\" e \"A fazer\". Marque outras etapas para incluí-las."}
          </p>
          <div className="flex flex-wrap gap-3">
            {stages.map((stage) => (
              <label key={stage.id} className="flex items-center gap-1.5 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={stageIds.includes(stage.id)}
                  onChange={() =>
                    setStageIds((prev) =>
                      prev.includes(stage.id) ? prev.filter((id) => id !== stage.id) : [...prev, stage.id],
                    )
                  }
                />
                {stage.name}
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-sm text-foreground-secondary">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={allSelected}
              disabled={visible.length === 0}
              onChange={() => setSelected(allSelected ? new Set() : new Set(visible.map((i) => i.id)))}
            />
            Selecionar todos
          </label>
          <span aria-live="polite">
            {visible.length} {visible.length === 1 ? "conteúdo encontrado" : "conteúdos encontrados"} ·{" "}
            {selectedVisible.length} {selectedVisible.length === 1 ? "selecionado" : "selecionados"}
          </span>
        </div>
        <Button type="button" disabled={selectedVisible.length === 0 || exporting} onClick={exportPdf}>
          {exporting ? "Gerando PDF…" : "Exportar roteiros em PDF"}
        </Button>
      </div>

      {exportError && (
        <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
          {exportError}
        </p>
      )}

      {isNavigating ? (
        <Card>
          <p className="text-sm text-foreground-secondary">Carregando conteúdos…</p>
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <p className="text-sm text-foreground-secondary">
            Nenhum conteúdo encontrado para os filtros selecionados.
          </p>
        </Card>
      ) : (
        <ul className="space-y-2">
          {visible.map((item) => (
            <li key={item.id}>
              <Card>
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1"
                    aria-label={`Selecionar ${item.title}`}
                    checked={selected.has(item.id)}
                    onChange={() => setSelected((prev) => toggle(prev, item.id))}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{item.title}</p>
                    <p className="text-xs text-foreground-secondary">
                      {formatBrDate(item.publishDate)}
                      {item.contentType ? ` · ${item.contentType}` : ""}
                      {item.stageName ? ` · ${item.stageName}` : ""}
                    </p>
                    {expanded.has(item.id) && (
                      <div className="mt-2 space-y-2 rounded-md bg-background-subtle p-3 text-sm text-foreground-secondary">
                        {item.description?.trim() && <p className="whitespace-pre-wrap">{item.description}</p>}
                        <p className="whitespace-pre-wrap">
                          {hasScript(item) ? item.script : "Roteiro não informado"}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={
                        hasScript(item)
                          ? "text-xs text-success"
                          : "rounded bg-warning-subtle px-1.5 py-0.5 text-xs text-warning"
                      }
                    >
                      {hasScript(item) ? "Com roteiro" : "Sem roteiro"}
                    </span>
                    <button
                      type="button"
                      className="text-xs text-accent"
                      onClick={() => setExpanded((prev) => toggle(prev, item.id))}
                    >
                      {expanded.has(item.id) ? "Ocultar" : "Visualizar"}
                    </button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
