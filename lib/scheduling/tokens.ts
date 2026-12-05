import "server-only";
import { randomBytes } from "node:crypto";
import { computeIntegrationTokenHash } from "@/lib/integrations/leads/auth";

// Reaproveita o MESMO pepper/HMAC de integration_credentials — é a mesma
// categoria de segredo (token opaco de URL verificado por hash), não uma
// credencial de provedor que precisasse de pepper próprio (CLAUDE.md §17).
function requirePepper(): string {
  const pepper = process.env.INTEGRATION_TOKEN_PEPPER;
  if (!pepper) throw new Error("INTEGRATION_TOKEN_PEPPER não configurado");
  return pepper;
}

export function generateBookingToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("hex");
  return { token, hash: computeIntegrationTokenHash(token, requirePepper()) };
}

export function hashBookingToken(token: string): string {
  return computeIntegrationTokenHash(token, requirePepper());
}
