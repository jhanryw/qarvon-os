import { notFound } from "next/navigation";
import { loadPublicConfig } from "@/lib/growth/public/config";
import { PublicCalculator } from "./public-calculator";

export const dynamic = "force-dynamic";

// Ativar/desativar é feito na administração (sem deploy): desativada => 404.
export default async function PublicCalculatorPage() {
  const config = await loadPublicConfig();
  if (!config) notFound();
  return <PublicCalculator config={config} />;
}
