import { rpc } from "@/lib/growth/public/http";
import type { Benchmark } from "@/lib/growth/benchmarks";

export interface PublicConfig {
  niches: Array<{ key: string; label: string }>; texts: Partial<Record<"title" | "subtitle" | "nextSteps" | "closing", string>>;
  capture_enabled: boolean; scheduling_enabled: boolean; notice_version: string; notice_text: string; promotional_option: boolean; variation_pct: number;
  benchmarks: Benchmark[];
}
// null = calculadora desativada, sem configuração ou configuração ambígua (organização não derivável).
export async function loadPublicConfig(): Promise<PublicConfig | null> {
  const { data, error } = await rpc()("calc_get_public_config", {});
  if (error || !data) return null;
  return data as PublicConfig;
}
