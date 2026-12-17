import { AppError } from "@/lib/errors";

// Marcadores usados em dados de QA/teste (ex.: "QA Test Empresa", "QA Teste Lead").
export const TEST_DATA_PATTERN = /(^|[^a-z])qa[ _-]*(test|teste)\b/i;

// Produção = NODE_ENV=production sem ALLOW_TEST_DATA=true. Ambiente de teste
// isolado (banco próprio) pode liberar com ALLOW_TEST_DATA=true.
export function isProductionLike(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "production" && env.ALLOW_TEST_DATA !== "true";
}

// Falha segura: impede criar cliente/lead com cara de dado de teste no ambiente real.
export function assertNotTestData(label: string, values: Array<string | null | undefined>, env: NodeJS.ProcessEnv = process.env): void {
  if (!isProductionLike(env)) return;
  if (values.some((v) => v && TEST_DATA_PATTERN.test(v))) {
    throw new AppError(
      "VALIDATION_ERROR",
      `${label} parece dado de teste ("QA Test"). Dados de teste não são permitidos no ambiente de produção; use um banco de testes isolado.`,
    );
  }
}
