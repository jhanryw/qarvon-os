import "server-only";
import { createHmac, randomBytes } from "node:crypto";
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

/**
 * Token de gerenciamento (cancelar/reagendar) DETERMINÍSTICO por reserva: derivado do segredo do servidor
 * + tipo + chave de idempotência. Reenviar a mesma reserva devolve o mesmo link, sem guardar o token em claro.
 */
export function deriveManageToken(bookingTypeId: string, idempotencyKey: string): string {
  return createHmac("sha256", requirePepper()).update(`manage:${bookingTypeId}:${idempotencyKey}`).digest("hex");
}
