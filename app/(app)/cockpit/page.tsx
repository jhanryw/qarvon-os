import { requireExecutivePage } from "@/lib/cockpit/access";
import { getCockpitSnapshot } from "@/lib/cockpit/queries";
import { resolvePeriod } from "@/lib/cockpit/logic";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { createClient } from "@/lib/supabase/server";
import { applyDueAmendments } from "@/lib/contracts/amendments";
import { saveCockpitSnapshot, getIndicatorHistory } from "@/lib/cockpit/history";
import { HistoryPanel } from "./history-panel";
import { SanttoriniPanel } from "./santtorini-panel";
import { CockpitView } from "./cockpit-view";
import { ArchiveGoalButton, GoalForm } from "./goal-forms";

export default async function CockpitPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { organization, organizationId } = await requireExecutivePage();
  const { periodo } = await searchParams;
  const period = resolvePeriod(periodo, dateInTimezone(organization.timezone)).key;
  await applyDueAmendments();
  const supabase = await createClient();
  const [snapshot, owners] = await Promise.all([
    getCockpitSnapshot(period),
    supabase.from("profiles").select("id, name").eq("organization_id", organizationId).eq("active", true).order("name"),
  ]);

  // Fotografia diária idempotente; nunca derruba o cockpit.
  await saveCockpitSnapshot(snapshot, organizationId);
  const history = await getIndicatorHistory(snapshot, organizationId);

  return (
    <>
    <CockpitView
      snapshot={snapshot}
      period={period}
      timezone={organization.timezone}
      goalActions={(id) => <ArchiveGoalButton id={id} />}
      goalForm={<GoalForm owners={owners.data ?? []} />}
    />
    <HistoryPanel rows={history} />
    <SanttoriniPanel />
    </>
  );
}
