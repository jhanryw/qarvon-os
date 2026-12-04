"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  DEFAULT_TEMPLATES,
  METRIC_LABELS,
  generateWeeklyReportText,
  type ReportMetricKey,
  type ReportMetricValues,
  type ReportTemplateGroup,
} from "@/lib/meta-marketing/reports";
import type { AggregatedMetrics, DerivedMetrics } from "@/lib/meta-marketing/types";

interface ReportsSectionProps {
  clientName: string;
  currency: string;
  current: AggregatedMetrics;
  currentDerived: DerivedMetrics;
  previous: AggregatedMetrics;
  previousDerived: DerivedMetrics;
  periodLabel: string;
}

const TEMPLATE_LABELS: Record<ReportTemplateGroup, string> = {
  MESSAGING: "Mensagens / WhatsApp",
  ECOMMERCE: "E-commerce",
  AWARENESS: "Reconhecimento de marca",
  LEAD_GEN: "Geração de leads",
  CUSTOM: "Personalizado",
};

const ALL_METRIC_KEYS = Object.keys(METRIC_LABELS) as ReportMetricKey[];

// Geração de relatório semanal (docs/specs/03-meta-marketing.md §7) — o
// cliente escolhe um modelo (ponto de partida editável), pode
// selecionar/remover e reordenar métricas (setas, sem drag-and-drop: uma
// biblioteca de DnD seria desproporcional para reordenar uma lista de
// ~5-10 itens, CLAUDE.md §13), e opcionalmente inclui a comparação com o
// período anterior. Texto gerado por generateWeeklyReportText
// (determinístico, sem IA) — só copiar para a área de transferência, o
// envio ao cliente continua manual (WhatsApp).
export function ReportsSection({
  clientName,
  currency,
  current,
  currentDerived,
  previous,
  previousDerived,
  periodLabel,
}: ReportsSectionProps) {
  const [group, setGroup] = useState<ReportTemplateGroup>("LEAD_GEN");
  const [metrics, setMetrics] = useState<ReportMetricKey[]>(DEFAULT_TEMPLATES.LEAD_GEN);
  const [includeComparison, setIncludeComparison] = useState(true);
  const [copied, setCopied] = useState(false);

  function handleGroupChange(nextGroup: ReportTemplateGroup) {
    setGroup(nextGroup);
    setMetrics(DEFAULT_TEMPLATES[nextGroup]);
    setCopied(false);
  }

  function toggleMetric(key: ReportMetricKey) {
    setCopied(false);
    setMetrics((current) => (current.includes(key) ? current.filter((m) => m !== key) : [...current, key]));
  }

  function moveMetric(index: number, direction: -1 | 1) {
    setCopied(false);
    setMetrics((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  const currentValues: ReportMetricValues = { ...current, ...currentDerived };
  const previousValues: ReportMetricValues = { ...previous, ...previousDerived };

  const reportText = useMemo(() => {
    return generateWeeklyReportText({
      clientName,
      periodLabel,
      currency,
      template: { group, metrics },
      metrics: currentValues,
      previousMetrics: includeComparison ? previousValues : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientName, periodLabel, currency, group, metrics, includeComparison]);

  async function handleCopy() {
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div>
      <h2 className="mb-3 text-sm font-semibold text-foreground">Relatório semanal</h2>

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div>
          <Select
            value={group}
            onChange={(event) => handleGroupChange(event.target.value as ReportTemplateGroup)}
            className="w-56"
          >
            {Object.entries(TEMPLATE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <label className="flex items-center gap-1.5 text-sm text-foreground-secondary">
          <input type="checkbox" checked={includeComparison} onChange={(event) => setIncludeComparison(event.target.checked)} />
          Comparar com período anterior
        </label>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-foreground-muted">
            Métricas disponíveis
          </p>
          <div className="flex flex-wrap gap-2">
            {ALL_METRIC_KEYS.filter((key) => !metrics.includes(key)).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleMetric(key)}
                className="rounded-sm bg-surface-hover px-2 py-1 text-xs text-foreground-secondary hover:bg-accent-subtle hover:text-accent"
              >
                + {METRIC_LABELS[key]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-foreground-muted">
            Métricas selecionadas (ordem do relatório)
          </p>
          <ul className="space-y-1">
            {metrics.map((key, index) => (
              <li key={key} className="flex items-center gap-2 text-sm text-foreground-secondary">
                <button type="button" onClick={() => moveMetric(index, -1)} disabled={index === 0} className="disabled:opacity-30">
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveMetric(index, 1)}
                  disabled={index === metrics.length - 1}
                  className="disabled:opacity-30"
                >
                  ↓
                </button>
                <span className="flex-1">{METRIC_LABELS[key]}</span>
                <button type="button" onClick={() => toggleMetric(key)} className="text-danger">
                  remover
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="rounded-md border border-border-subtle bg-background-subtle p-3">
        <pre className="whitespace-pre-wrap text-sm text-foreground">{reportText}</pre>
      </div>

      <Button type="button" variant="secondary" className="mt-3" onClick={handleCopy}>
        {copied ? "Copiado!" : "Copiar relatório"}
      </Button>
    </div>
  );
}
