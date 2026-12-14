"use client";

import { useOrgToday } from "@/components/layout/org-timezone";
import { useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { TaskDrawer } from "@/app/(app)/producao/[clientId]/task-drawer";
import type {
  ProductionTaskListItem,
  ProductionTaskIndicators,
  ProductionStage,
} from "@/lib/production/queries";
import type { ProfileOption } from "@/lib/profiles/queries";
import type { Client } from "@/lib/clients/queries";

interface ProductionTaskListClientProps {
  tasks: ProductionTaskListItem[];
  indicators: ProductionTaskIndicators;
  stages: ProductionStage[];
  profiles: ProfileOption[];
  clients: Client[];
  showResponsibleFilter: boolean;
  basePath: string;
}

const PRIORITY_LABEL: Record<ProductionTaskListItem["priority"], string> = {
  LOW: "Baixa",
  MEDIUM: "Média",
  HIGH: "Alta",
};

const PRIORITY_TONE: Record<ProductionTaskListItem["priority"], string> = {
  LOW: "bg-foreground-muted/10 text-foreground-muted",
  MEDIUM: "bg-warning-subtle text-warning",
  HIGH: "bg-danger-subtle text-danger",
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("pt-BR");
}

function rowTone(task: ProductionTaskListItem, today: string): string {
  if (task.isFinalStage) return "";
  if (task.productionDeadline) {
    if (task.productionDeadline < today) return "bg-danger-subtle/40";
  }
  return "";
}

export function ProductionTaskListClient({
  tasks,
  indicators,
  stages,
  profiles,
  clients,
  showResponsibleFilter,
  basePath,
}: ProductionTaskListClientProps) {
  const today = useOrgToday();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);

  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.push(`${pathname}?${next.toString()}`);
  }

  function clearFilters() {
    router.push(basePath);
  }

  const hasFilters = searchParams.toString().length > 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-4">
          <p className="text-xs text-foreground-muted">Pendentes</p>
          <p className="text-2xl font-semibold text-foreground">{indicators.pending}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-foreground-muted">Atrasadas</p>
          <p className="text-2xl font-semibold text-danger">{indicators.overdue}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-foreground-muted">Concluídas</p>
          <p className="text-2xl font-semibold text-accent-strong">{indicators.completed}</p>
        </Card>
      </div>

      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div>
          <label className="mb-1 block text-xs text-foreground-muted">Cliente</label>
          <Select
            value={searchParams.get("cliente") ?? ""}
            onChange={(event) => updateFilter("cliente", event.target.value)}
            className="min-w-[160px]"
          >
            <option value="">Todos</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.trade_name}
              </option>
            ))}
          </Select>
        </div>

        {showResponsibleFilter && (
          <div>
            <label className="mb-1 block text-xs text-foreground-muted">Responsável</label>
            <Select
              value={searchParams.get("responsavel") ?? ""}
              onChange={(event) => updateFilter("responsavel", event.target.value)}
              className="min-w-[160px]"
            >
              <option value="">Todos</option>
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs text-foreground-muted">Prioridade</label>
          <Select
            value={searchParams.get("prioridade") ?? ""}
            onChange={(event) => updateFilter("prioridade", event.target.value)}
            className="min-w-[140px]"
          >
            <option value="">Todas</option>
            <option value="LOW">Baixa</option>
            <option value="MEDIUM">Média</option>
            <option value="HIGH">Alta</option>
          </Select>
        </div>

        <div>
          <label className="mb-1 block text-xs text-foreground-muted">Etapa</label>
          <Select
            value={searchParams.get("etapa") ?? ""}
            onChange={(event) => updateFilter("etapa", event.target.value)}
            className="min-w-[160px]"
          >
            <option value="">Todas</option>
            {stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label className="mb-1 block text-xs text-foreground-muted">Prazo até</label>
          <Input
            type="date"
            value={searchParams.get("prazo") ?? ""}
            onChange={(event) => updateFilter("prazo", event.target.value)}
          />
        </div>

        <div>
          <label className="mb-1 flex items-center gap-2 text-xs text-foreground-muted">
            <input
              type="checkbox"
              checked={searchParams.get("arquivadas") === "1"}
              onChange={(event) => updateFilter("arquivadas", event.target.checked ? "1" : "")}
            />
            Mostrar arquivadas
          </label>
        </div>

        {hasFilters && (
          <Button type="button" variant="secondary" onClick={clearFilters}>
            Limpar filtros
          </Button>
        )}
      </Card>

      <Card className="overflow-x-auto p-0">
        {tasks.length === 0 ? (
          <p className="p-6 text-sm text-foreground-muted">Nenhuma tarefa encontrada.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-foreground-muted">
                <th className="px-4 py-2">Título</th>
                <th className="px-4 py-2">Cliente</th>
                <th className="px-4 py-2">Etapa</th>
                <th className="px-4 py-2">Responsável</th>
                <th className="px-4 py-2">Prioridade</th>
                <th className="px-4 py-2">Prazo</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr
                  key={task.id}
                  onClick={() => setOpenTaskId(task.id)}
                  className={cn(
                    "cursor-pointer border-b border-border last:border-0 hover:bg-foreground-muted/5",
                    rowTone(task, today),
                  )}
                >
                  <td className="px-4 py-2 text-foreground">
                    {task.title}
                    {task.archivedAt && (
                      <span className="ml-2 rounded bg-foreground-muted/10 px-1.5 py-0.5 text-[10px] font-medium text-foreground-muted">
                        Arquivada
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-foreground-secondary">{task.clientName ?? "—"}</td>
                  <td className="px-4 py-2 text-foreground-secondary">{task.stageName ?? "—"}</td>
                  <td className="px-4 py-2 text-foreground-secondary">{task.responsibleName ?? "—"}</td>
                  <td className="px-4 py-2">
                    <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", PRIORITY_TONE[task.priority])}>
                      {PRIORITY_LABEL[task.priority]}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-foreground-secondary">{formatDate(task.productionDeadline)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <TaskDrawer
        taskId={openTaskId}
        profiles={profiles}
        onClose={() => setOpenTaskId(null)}
        onCommentAdded={() => router.refresh()}
        onArchiveChanged={() => {
          setOpenTaskId(null);
          router.refresh();
        }}
      />
    </div>
  );
}
