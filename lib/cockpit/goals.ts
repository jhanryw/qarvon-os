import { z } from "zod";
import { requireExecutive } from "@/lib/cockpit/access";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";
import { GOAL_METRICS, type Goal, type GoalMetric } from "@/lib/cockpit/types";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
export const createGoalSchema = z
  .object({
    metric: z.enum(Object.keys(GOAL_METRICS) as [GoalMetric, ...GoalMetric[]]),
    target: z.coerce.number().positive("O valor da meta deve ser maior que zero.").max(999_999_999_999),
    ownerProfileId: z.string().uuid("Escolha o responsável."),
    startsOn: date,
    endsOn: date,
  })
  .strict()
  .refine((g) => g.endsOn >= g.startsOn, { message: "A data final deve ser igual ou posterior à inicial." });

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabela fora de types/database.ts
const db = async () => (await createClient()) as any;

export async function listGoals(): Promise<Goal[]> {
  const { organizationId } = await requireExecutive();
  const supabase = await db();
  const [goals, profiles] = await Promise.all([
    supabase
      .from("executive_goals")
      .select("id, metric_key, target, owner_profile_id, starts_on, ends_on")
      .eq("organization_id", organizationId)
      .is("archived_at", null)
      .order("ends_on", { ascending: true }),
    supabase.from("profiles").select("id, name").eq("organization_id", organizationId),
  ]);
  if (goals.error || profiles.error) {
    throw new AppError("DATABASE_ERROR", "Falha ao consultar metas.", goals.error ?? profiles.error);
  }
  const names = new Map((profiles.data as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]));
  return (
    goals.data as Array<{
      id: string;
      metric_key: GoalMetric;
      target: string;
      owner_profile_id: string;
      starts_on: string;
      ends_on: string;
    }>
  ).map((g) => ({
    id: g.id,
    metric: g.metric_key,
    target: Number(g.target),
    ownerName: names.get(g.owner_profile_id) ?? "—",
    startsOn: g.starts_on,
    endsOn: g.ends_on,
  }));
}

export async function createGoal(input: unknown): Promise<void> {
  const goal = createGoalSchema.parse(input);
  const { organizationId } = await requireExecutive();
  const supabase = await db();
  const { error } = await supabase.from("executive_goals").insert({
    organization_id: organizationId,
    metric_key: goal.metric,
    target: goal.target,
    owner_profile_id: goal.ownerProfileId,
    starts_on: goal.startsOn,
    ends_on: goal.endsOn,
  });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao salvar a meta.", error);
}

export async function archiveGoal(input: unknown): Promise<void> {
  const id = z.string().uuid().parse(input);
  const { organizationId } = await requireExecutive();
  const supabase = await db();
  const { error } = await supabase
    .from("executive_goals")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id)
    .eq("organization_id", organizationId);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao arquivar a meta.", error);
}
