"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  saveTemplateSectionsAction,
  previewContractTemplateAction,
  listKnownPlaceholdersAction,
  listContractTemplateVersionsAction,
} from "@/lib/contracts/actions";
import type { ContractTemplateWithSections, ContractTemplateVersionEntry } from "@/lib/contracts/queries";
import type { RenderedSection } from "@/lib/contracts/render";

interface SectionDraft {
  position: number;
  heading: string;
  body: string;
}

export function TemplateEditor({
  initialTemplate,
  initialVersions,
}: {
  initialTemplate: ContractTemplateWithSections;
  initialVersions: ContractTemplateVersionEntry[];
}) {
  const [template, setTemplate] = useState(initialTemplate);
  const [versions, setVersions] = useState(initialVersions);
  const [sections, setSections] = useState<SectionDraft[]>(
    initialTemplate.sections.map((s) => ({ position: s.position, heading: s.heading, body: s.body })),
  );
  const [knownPlaceholders, setKnownPlaceholders] = useState<readonly string[]>([]);
  const [preview, setPreview] = useState<RenderedSection[] | null>(null);
  const [unknownPlaceholders, setUnknownPlaceholders] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    void listKnownPlaceholdersAction().then(setKnownPlaceholders);
  }, []);

  function updateSection(index: number, patch: Partial<SectionDraft>) {
    setSections((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  function addSection() {
    const nextPosition = sections.length > 0 ? Math.max(...sections.map((s) => s.position)) + 10 : 10;
    setSections((prev) => [...prev, { position: nextPosition, heading: "NOVA CLÁUSULA", body: "" }]);
  }

  function removeSection(index: number) {
    setSections((prev) => prev.filter((_, i) => i !== index));
  }

  function handleSave() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await saveTemplateSectionsAction({ templateId: template.id, sections });
      if (result.status === "success" && result.template) {
        setTemplate(result.template);
        setSections(result.template.sections.map((s) => ({ position: s.position, heading: s.heading, body: s.body })));
        setMessage("Cláusulas salvas. A redação anterior foi preservada no histórico de versões do modelo.");
        const versionsResult = await listContractTemplateVersionsAction(template.id);
        if (versionsResult.status === "success") setVersions(versionsResult.versions ?? []);
      } else {
        setError(result.message ?? "Falha ao salvar cláusulas.");
      }
    });
  }

  function handlePreview() {
    setError(null);
    startTransition(async () => {
      const result = await previewContractTemplateAction({ sections });
      if (result.status === "success") {
        setPreview(result.rendered ?? []);
        setUnknownPlaceholders(result.unknownPlaceholders ?? []);
      } else {
        setError(result.message ?? "Falha ao gerar pré-visualização.");
      }
    });
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/contratos/modelos" className="text-xs text-foreground-muted hover:underline">
        ← Modelos
      </Link>
      <h1 className="mt-2 text-xl font-semibold text-foreground">{template.name}</h1>
      {!template.active && <p className="text-xs text-foreground-muted">(modelo arquivado)</p>}

      {error && (
        <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">
          {message}
        </p>
      )}

      <div className="mt-4 rounded-md border border-neutral-200 p-3 text-xs text-foreground-muted">
        <p className="mb-1 font-medium text-foreground">Variáveis disponíveis</p>
        <p>
          Use <code>{"{{nome}}"}</code> no texto da cláusula. Variáveis reconhecidas:{" "}
          {knownPlaceholders.map((key) => (
            <code key={key} className="mr-1 rounded bg-neutral-100 px-1">
              {`{{${key}}}`}
            </code>
          ))}
        </p>
      </div>

      <div className="mt-4 space-y-3">
        {sections
          .slice()
          .sort((a, b) => a.position - b.position)
          .map((section, index) => (
            <div key={index} className="rounded-md border border-neutral-200 p-3">
              <div className="flex gap-2">
                <Input
                  type="number"
                  value={section.position}
                  onChange={(e) => updateSection(index, { position: Number(e.target.value) })}
                  className="w-20"
                />
                <Input
                  value={section.heading}
                  onChange={(e) => updateSection(index, { heading: e.target.value })}
                  className="flex-1"
                />
                <Button type="button" variant="secondary" onClick={() => removeSection(index)}>
                  Remover
                </Button>
              </div>
              <Textarea
                rows={5}
                value={section.body}
                onChange={(e) => updateSection(index, { body: e.target.value })}
                className="mt-2 font-mono text-xs"
              />
            </div>
          ))}
      </div>

      <div className="mt-3 flex gap-2">
        <Button type="button" variant="secondary" onClick={addSection}>
          + adicionar cláusula
        </Button>
        <Button type="button" variant="secondary" onClick={handlePreview} disabled={isPending}>
          Pré-visualizar (dados fictícios)
        </Button>
        <Button type="button" onClick={handleSave} disabled={isPending}>
          Salvar cláusulas
        </Button>
      </div>

      {preview && (
        <div className="mt-4 rounded-md border border-neutral-200 p-4">
          <p className="mb-2 text-xs font-medium text-foreground-muted">
            Pré-visualização (dados fictícios — nunca de cliente real)
          </p>
          {unknownPlaceholders.length > 0 && (
            <p className="mb-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Placeholder(s) não reconhecido(s), ficarão sem substituir na minuta real:{" "}
              {unknownPlaceholders.join(", ")}
            </p>
          )}
          {preview.map((section, index) => (
            <div key={index} className="mb-3">
              <p className="text-xs font-semibold text-foreground">{section.heading}</p>
              <p className="whitespace-pre-wrap text-xs text-foreground-muted">{section.body}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-6">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Versões anteriores do modelo</h2>
        {versions.length === 0 && (
          <p className="text-xs text-foreground-muted">Nenhuma edição anterior registrada.</p>
        )}
        <ul className="space-y-1">
          {versions.map((version) => (
            <li key={version.id} className="rounded-md border border-neutral-200 p-2 text-xs">
              Versão {version.version_number} · {new Date(version.created_at).toLocaleString("pt-BR")} ·{" "}
              {version.sections_snapshot.length} cláusula(s)
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
