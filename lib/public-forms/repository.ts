import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseFormConfig } from "@/lib/public-forms/config-schema";
import type { FormConfig } from "@/lib/public-forms/forms";

// Carregamento server-side do formulário PUBLICADO. Só a configuração pública
// sai daqui (nunca organização, ids de versão ou dados de sessão).
export interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface ResolvedForm {
  formId: string;
  versionId: string;
  label: string;
  config: FormConfig;
}

function toResolved(data: unknown): ResolvedForm | null {
  if (!data || typeof data !== "object") return null;
  const d = data as { form_id: string; version_id: string; label: string; config: unknown };
  const config = parseFormConfig(d.config);
  return config ? { formId: d.form_id, versionId: d.version_id, label: d.label, config } : null;
}

export async function getPublishedForm(slug: string, client: RpcClient = createAdminClient() as unknown as RpcClient) {
  const { data, error } = await client.rpc("get_published_form", { p_slug: slug });
  if (error) throw new Error("form_lookup_failed");
  return toResolved(data);
}

export async function resolveFormVersion(slug: string, sessionKey: string, label: string, client: RpcClient = createAdminClient() as unknown as RpcClient) {
  const { data, error } = await client.rpc("resolve_form_version", { p_slug: slug, p_session_key: sessionKey, p_label: label });
  if (error) throw new Error("form_lookup_failed");
  return toResolved(data);
}

// Cache curto só para decidir existência de slug no proxy (evita uma consulta
// por requisição). Publicar/despublicar propaga em até TTL.
const TTL_MS = 30_000;
const slugCache = new Map<string, { at: number; ok: boolean }>();
export async function isPublishedSlug(slug: string, client?: RpcClient, now = Date.now()): Promise<boolean> {
  const hit = slugCache.get(slug);
  if (hit && now - hit.at < TTL_MS) return hit.ok;
  let ok = false;
  try {
    ok = (await getPublishedForm(slug, client)) !== null;
  } catch {
    return false; // falha de infraestrutura: 404 transitório, sem cache
  }
  if (slugCache.size > 500) slugCache.clear();
  slugCache.set(slug, { at: now, ok });
  return ok;
}
export function clearSlugCache() { slugCache.clear(); }
