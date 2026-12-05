"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createContractTemplateAction,
  duplicateContractTemplateAction,
  updateContractTemplateAction,
} from "@/lib/contracts/actions";
import type { ContractTemplate } from "@/lib/contracts/queries";

export function TemplatesList({ initialTemplates }: { initialTemplates: ContractTemplate[] }) {
  const [templates, setTemplates] = useState(initialTemplates);
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleCreate() {
    if (!newName.trim()) {
      setError("Informe um nome para o modelo.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await createContractTemplateAction({ name: newName.trim() });
      if (result.status === "success" && result.template) {
        setTemplates((prev) => [...prev, result.template!]);
        setNewName("");
        setIsCreating(false);
      } else {
        setError(result.message ?? "Falha ao criar modelo.");
      }
    });
  }

  function handleDuplicate(template: ContractTemplate) {
    setError(null);
    startTransition(async () => {
      const result = await duplicateContractTemplateAction({
        templateId: template.id,
        newName: `${template.name} (cópia)`,
      });
      if (result.status === "success" && result.template) {
        setTemplates((prev) => [...prev, result.template!]);
      } else {
        setError(result.message ?? "Falha ao duplicar modelo.");
      }
    });
  }

  function handleToggleActive(template: ContractTemplate) {
    setError(null);
    startTransition(async () => {
      const result = await updateContractTemplateAction({
        templateId: template.id,
        name: template.name,
        description: template.description,
        active: !template.active,
      });
      if (result.status === "success" && result.template) {
        setTemplates((prev) => prev.map((t) => (t.id === template.id ? result.template! : t)));
      } else {
        setError(result.message ?? "Falha ao atualizar modelo.");
      }
    });
  }

  return (
    <div>
      <div className="mb-4 flex justify-end">
        {!isCreating && (
          <Button type="button" onClick={() => setIsCreating(true)}>
            Novo modelo
          </Button>
        )}
      </div>

      {isCreating && (
        <div className="mb-4 flex gap-2 rounded-md border border-neutral-200 p-3">
          <Input
            placeholder="Nome do modelo"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Button type="button" onClick={handleCreate} disabled={isPending}>
            Criar
          </Button>
          <Button type="button" variant="secondary" onClick={() => setIsCreating(false)} disabled={isPending}>
            Cancelar
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <ul className="space-y-2">
        {templates.map((template) => (
          <li key={template.id} className="flex items-center justify-between rounded-md border border-neutral-200 p-3">
            <div>
              <Link href={`/contratos/modelos/${template.id}`} className="text-sm font-medium text-foreground hover:underline">
                {template.name}
              </Link>
              {!template.active && <span className="ml-2 text-xs text-foreground-muted">(arquivado)</span>}
              {template.description && <p className="text-xs text-foreground-muted">{template.description}</p>}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => handleDuplicate(template)} disabled={isPending}>
                Duplicar
              </Button>
              <Button type="button" variant="secondary" onClick={() => handleToggleActive(template)} disabled={isPending}>
                {template.active ? "Arquivar" : "Reativar"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
