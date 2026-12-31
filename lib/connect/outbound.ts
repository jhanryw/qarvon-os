// Webhooks de saída assinados (n8n, ERP). HMAC-SHA256 do corpo com o segredo do endpoint.
import { AppError } from "@/lib/errors";
import { must, run } from "@/lib/connect/db";
import { decrypt, encrypt, hmac, randomToken } from "@/lib/connect/crypto";
import { secretContext, type Deps } from "@/lib/connect/messaging";
import type { Company, Json } from "@/lib/connect/types";

export const OUTBOUND_EVENTS = ["contact.created", "status.changed", "cancellation", "sale.confirmed", "payment.confirmed", "message.received", "message.status"] as const;

/** Bloqueia destinos internos óbvios (SSRF). Só https com nome público. */
export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw); } catch { throw new AppError("VALIDATION_ERROR", "URL inválida."); }
  const h = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || !h.includes(".") || /^[\d.]+$/.test(h) || h.startsWith("[") || /(^|\.)(localhost|local|internal|lan|home|test|arpa)$/.test(h)) {
    throw new AppError("VALIDATION_ERROR", "Use uma URL https pública.");
  }
  return url;
}

export async function createEndpoint(deps: Deps, company: Company, url: string, events: string[]) {
  assertPublicUrl(url);
  const id = crypto.randomUUID();
  const secret = `whsec_${randomToken(24)}`;
  await run(deps.db.from("connect_outbound_endpoints").insert({
    id, organization_id: company.organization_id, company_id: company.id, url,
    events: events.filter((e) => (OUTBOUND_EVENTS as readonly string[]).includes(e)), secret_encrypted: encrypt(secret, secretContext("endpoint", company.id, id)),
  }), "endpoint.create");
  return { id, secret }; // exibido uma única vez
}

export async function queueDelivery(deps: Deps, company: Company, endpointId: string, event: string, payload: Record<string, Json>): Promise<boolean> {
  const endpoint = (await deps.db.from("connect_outbound_endpoints").select("id").eq("id", endpointId).eq("company_id", company.id).eq("active", true).maybeSingle()).data;
  if (!endpoint) return false;
  await run(deps.db.from("connect_outbound_deliveries").insert({ organization_id: company.organization_id, company_id: company.id, endpoint_id: endpointId, event, payload }), "delivery.queue");
  return true;
}

export async function queueOutbound(deps: Deps, company: Company, event: string, payload: Record<string, Json>) {
  const list = await must(deps.db.from("connect_outbound_endpoints").select("id,events").eq("company_id", company.id).eq("active", true), "endpoints");
  for (const e of list) if (e.events.includes(event)) await queueDelivery(deps, company, e.id, event, payload);
}

export async function processDeliveries(deps: Deps, deadline: number, fetchImpl: typeof fetch = fetch) {
  while (Date.now() < deadline) {
    const batch = await must(deps.db.rpc("connect_claim_deliveries", { p_limit: 10 }), "claim.deliveries");
    if (!batch.length) break;
    for (const d of batch) {
      let status: number | null = null;
      try {
        const endpoint = await must(deps.db.from("connect_outbound_endpoints").select("*").eq("id", d.endpoint_id).eq("company_id", d.company_id).single(), "endpoint");
        const body = JSON.stringify({ id: d.id, event: d.event, created_at: d.created_at, data: d.payload });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const secret = decrypt(endpoint.secret_encrypted, secretContext("endpoint", d.company_id, endpoint.id));
        const res = await fetchImpl(assertPublicUrl(endpoint.url), {
          method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000), body,
          headers: { "Content-Type": "application/json", "X-Qarvon-Timestamp": timestamp, "X-Qarvon-Signature": `sha256=${hmac(`${timestamp}.${body}`, secret)}` },
        });
        status = res.status;
      } catch (error) {
        console.error("[connect:delivery]", error instanceof Error ? error.name : "erro");
      }
      const ok = status !== null && status >= 200 && status < 300;
      await run(deps.db.from("connect_outbound_deliveries").update({
        status: ok ? "DONE" : d.attempts >= 6 ? "DEAD" : "FAILED", response_status: status, locked_at: null,
        next_attempt_at: new Date(Date.now() + 2 ** d.attempts * 60_000).toISOString(),
      }).eq("id", d.id), "delivery.finish");
    }
  }
}
