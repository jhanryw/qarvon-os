"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { saveDiagnosisAction, type SaveResult } from "@/lib/commercial/actions";
import { BAND_LABELS, BLOCKERS, computeScore, CRITERIA, type BlockerKey } from "@/lib/commercial/score";
import type { Diagnosis } from "@/lib/commercial/schemas";
import { Field } from "./fields";

const TEXTS = [
  ["company", "Empresa / CNPJ", false], ["segment", "Mercado ou segmento", false], ["location", "Unidades e região", false], ["decisionMakers", "Decisores e responsáveis", false],
  ["objective", "Objetivo", true], ["facts", "Fatos confirmados", true], ["assumptions", "Suposições a validar", true], ["bottlenecks", "Gargalos", true],
  ["objections", "Objeções ouvidas", true], ["pending", "Pendências", true], ["sources", "Fontes", true], ["justification", "Justificativa da avaliação", true],
] as const;

export function DiagnosisForm({ leadId, initial, segment, company }: { leadId: string; initial?: Diagnosis; segment: string; company: string }) {
  const router = useRouter();
  const [text, setText] = useState(() => Object.fromEntries(TEXTS.map(([k]) => [k, initial?.[k] ?? (k === "segment" ? segment : k === "company" ? company : "")])) as Record<(typeof TEXTS)[number][0], string>);
  const [niches, setNiches] = useState((initial?.niches ?? []).join(", "));
  const [grades, setGrades] = useState<Record<string, number | null>>(initial?.grades ?? {});
  const [blockers, setBlockers] = useState<BlockerKey[]>(initial?.blockers ?? []);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [pending, start] = useTransition();
  const score = computeScore(grades, blockers);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await saveDiagnosisAction(leadId, { ...text, niches: niches.split(",").map((s) => s.trim()).filter(Boolean), grades, blockers });
      setResult(r);
      if (r.status === "success") router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-border bg-surface p-4">
      <div className="grid gap-3 md:grid-cols-2">
        {TEXTS.map(([k, label, area]) => <Field key={k} id={`d-${k}`} label={label} area={area} value={text[k]} onChange={(v) => setText({ ...text, [k]: v })} />)}
        <Field id="d-niches" label="Nichos ou frentes" value={niches} onChange={setNiches} hint="Separe por vírgula. Qualquer mercado; pode ficar vazio." />
      </div>
      <fieldset className="grid gap-3 md:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Critérios (0 a 3)</legend>
        {CRITERIA.map((c) => (
          <div key={c.key}>
            <Label htmlFor={`g-${c.key}`}>{c.label} (peso {c.weight})</Label>
            <Select id={`g-${c.key}`} value={grades[c.key] ?? ""} onChange={(e) => setGrades({ ...grades, [c.key]: e.target.value === "" ? null : Number(e.target.value) })}>
              <option value="">Não avaliado</option>
              {c.rubric.map((r, i) => <option key={i} value={i}>{i} — {r}</option>)}
            </Select>
          </div>
        ))}
      </fieldset>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Impedimentos críticos</legend>
        {(Object.keys(BLOCKERS) as BlockerKey[]).map((k) => (
          <label key={k} className="flex items-center gap-2 py-1 text-sm">
            <input type="checkbox" checked={blockers.includes(k)} onChange={(e) => setBlockers(e.target.checked ? [...blockers, k] : blockers.filter((b) => b !== k))} />
            {BLOCKERS[k]}
          </label>
        ))}
      </fieldset>
      <p className="text-sm" aria-live="polite">
        <strong>{score.score} pontos · {BAND_LABELS[score.band]}</strong>
        {score.missing.length > 0 && <span className="text-foreground-muted"> · {score.missing.length} critério(s) sem avaliação</span>}
      </p>
      <Button type="submit" disabled={pending}>{pending ? "Salvando..." : "Salvar nova versão"}</Button>
      {result && <p role="status" className={result.status === "success" ? "text-sm text-success" : "text-sm text-danger"}>{result.message}</p>}
    </form>
  );
}
