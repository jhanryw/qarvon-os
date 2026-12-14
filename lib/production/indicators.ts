import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
// Função pura (sem import de "server-only"), separada de queries.ts só
// para poder ser testada diretamente com Vitest.

export interface ProductionTaskIndicators {
  pending: number;
  overdue: number;
  completed: number;
}

// Pendente = não está na etapa final e não venceu; atrasada = prazo de
// produção já passou e a tarefa não está na etapa final; concluída =
// está na etapa de maior posição (etapa "final" do board, ex.: Publicado).
export function computeProductionTaskIndicators(
  tasks: { productionDeadline: string | null; isFinalStage: boolean }[],
  today: string = dateInTimezone(DEFAULT_TIMEZONE),
): ProductionTaskIndicators {
  let pending = 0;
  let overdue = 0;
  let completed = 0;
  for (const task of tasks) {
    if (task.isFinalStage) {
      completed += 1;
      continue;
    }
    if (task.productionDeadline && task.productionDeadline < today) {
      overdue += 1;
    } else {
      pending += 1;
    }
  }
  return { pending, overdue, completed };
}
