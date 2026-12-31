// Um ciclo do Connect. Chamado pelo worker do processo, pelo job HTTP e logo após receber um webhook.
import { connectDb, must, run } from "@/lib/connect/db";
import { connectEnv } from "@/lib/connect/env";
import { dispatchQueue, type Deps } from "@/lib/connect/messaging";
import { processWebhooks } from "@/lib/connect/webhooks";
import { processCampaigns } from "@/lib/connect/campaigns";
import { processRuns, scheduleDateTriggers } from "@/lib/connect/automations";
import { processDeliveries } from "@/lib/connect/outbound";

let running = false;
let lastMaintenance = 0;

/** Retenção configurável por empresa. */
export async function applyRetention(deps: Deps) {
  const companies = await must(deps.db.from("connect_companies").select("id,message_retention_days,event_retention_days"), "retention");
  const before = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  for (const c of companies) {
    await run(deps.db.from("connect_webhook_events").delete().eq("company_id", c.id).lt("received_at", before(c.event_retention_days)), "retention.webhooks");
    if (c.message_retention_days) await run(deps.db.from("connect_messages").delete().eq("company_id", c.id).lt("created_at", before(c.message_retention_days)), "retention.messages");
  }
  await run(deps.db.from("connect_webhook_events").delete().is("company_id", null).lt("received_at", before(7)), "retention.orphans");
  await run(deps.db.from("connect_onboarding_sessions").update({ status: "EXPIRED" }).eq("status", "OPEN").lt("expires_at", new Date().toISOString()), "sessions.expire");
}

export async function connectTick(deps: Deps = { db: connectDb() }, budgetMs = 40_000): Promise<{ skipped: boolean }> {
  if (running) return { skipped: true };
  running = true;
  const deadline = Date.now() + budgetMs;
  const step = async (name: string, work: () => Promise<unknown>) => {
    try { await work(); } catch (error) { console.error(`[connect:worker:${name}]`, error instanceof Error ? error.message : "erro"); }
  };
  try {
    await step("webhooks", () => processWebhooks(deps, deadline));
    await step("date-triggers", () => scheduleDateTriggers(deps));
    await step("automations", () => processRuns(deps, deadline));
    await step("campaigns", () => processCampaigns(deps));
    if (deps.globalEnabled ?? connectEnv().sendingEnabled) await step("messages", () => dispatchQueue(deps, deadline));
    await step("outbound", () => processDeliveries(deps, deadline));
    if (Date.now() - lastMaintenance > 6 * 3600_000) {
      lastMaintenance = Date.now();
      await step("retention", () => applyRetention(deps));
    }
    return { skipped: false };
  } finally {
    running = false;
  }
}
