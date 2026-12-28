"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/require-permission";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
import { TYPE_KEYS } from "@/lib/intelligence/catalog";
import { INDICATORS, KINDS, LIMIT_KEYS, MODES, parseSettings, withActivation, type Settings } from "@/lib/intelligence/config";
import type { Db } from "@/lib/performance/load";
import type { FormState } from "@/lib/performance/actions";

async function context() {
  await requirePermission("notifications.manage");
  const { organizationId } = await getTenantContext();
  return { organizationId, db: (await createClient()) as Db };
}

/** campo vazio = herdar (cliente) ou desligado (agência) */
function readTypes(form: FormData): NonNullable<Settings["types"]> {
  const types: NonNullable<Settings["types"]> = {};
  for (const key of TYPE_KEYS) {
    const value = z.enum(MODES).or(z.literal("")).parse(form.get(key) ?? "");
    if (value) types[key] = value;
  }
  return types;
}

/** campo vazio herda; número com vírgula ou ponto */
function readNumbers<K extends string>(form: FormData, prefix: string, keys: readonly K[]): Partial<Record<K, number>> | undefined {
  const out: Partial<Record<K, number>> = {};
  for (const key of keys) {
    const raw = String(form.get(`${prefix}_${key}`) ?? "").trim().replace(",", ".");
    if (raw) out[key] = z.coerce.number().positive().max(1_000_000).parse(raw);
  }
  return Object.keys(out).length ? out : undefined;
}

const indicatorList = z.array(z.enum(INDICATORS as [(typeof INDICATORS)[number], ...typeof INDICATORS]));

function readPreferences(form: FormData, own: { internal: boolean; share: boolean }): Partial<Settings> {
  const objectives = z.array(z.enum(KINDS)).parse(form.getAll("objectives"));
  return {
    limits: readNumbers(form, "limit", LIMIT_KEYS),
    maxCost: readNumbers(form, "max", KINDS),
    objectives: objectives.length ? objectives : undefined, // nenhum marcado = todos / herdar
    indicators: own.internal ? indicatorList.parse(form.getAll("indicators")) : undefined,
    shareIndicators: own.share ? indicatorList.parse(form.getAll("share_indicators")) : undefined,
  };
}

async function orgSettings(db: Db, organizationId: string): Promise<Settings> {
  const { data, error } = await db.from("notification_settings").select("config").eq("organization_id", organizationId).maybeSingle();
  if (error) throw new Error(error.message);
  return parseSettings(data?.config);
}

function failed(e: unknown): FormState {
  console.error("motor:", e instanceof Error ? e.message : "erro");
  return { ok: false, message: "Não foi possível salvar. Verifique se a migration foi aplicada." };
}

export async function saveOrgNotificationSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  try {
    const { db, organizationId } = await context();
    const previous = await orgSettings(db, organizationId);
    const config = withActivation(previous, { types: readTypes(form), ...readPreferences(form, { internal: true, share: true }), orgSummary: form.get("org_summary") === "on" }, new Date());
    const { error } = await db.from("notification_settings").upsert({ organization_id: organizationId, config, updated_at: new Date().toISOString() }, { onConflict: "organization_id" });
    if (error) return failed(new Error(error.message));
  } catch (e) {
    return failed(e);
  }
  revalidatePath("/configuracoes/notificacoes");
  return { ok: true, message: "Configuração salva." };
}

export async function saveClientNotificationSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  try {
    const { db, organizationId } = await context();
    const clientId = z.uuid().parse(form.get("client_id"));
    const org = await orgSettings(db, organizationId);
    const current = await db.from("client_notification_settings").select("config").eq("organization_id", organizationId).eq("client_id", clientId).maybeSingle();
    if (current.error) return failed(new Error(current.error.message));
    const config = withActivation(parseSettings(current.data?.config), { enabled: form.get("enabled") === "on", types: readTypes(form), ...readPreferences(form, { internal: form.get("own_indicators") === "on", share: form.get("own_share_indicators") === "on" }) }, new Date(), org);
    // a chave composta (cliente, organização) recusa cliente de outra organização
    const { error } = await db.from("client_notification_settings").upsert({ client_id: clientId, organization_id: organizationId, config, updated_at: new Date().toISOString() }, { onConflict: "client_id" });
    if (error) return failed(new Error(error.message));
    revalidatePath(`/clientes/${clientId}`);
  } catch (e) {
    return failed(e);
  }
  return { ok: true, message: "Configuração do cliente salva." };
}
