import { createHash, randomBytes } from "node:crypto";

// Tokens de sessão e de relatório: 256 bits aleatórios (base64url, 43 caracteres). Só o hash SHA-256 é guardado.
export function newToken(): string { return randomBytes(32).toString("base64url"); }
export function hashToken(token: string): string { return createHash("sha256").update(token).digest("hex"); }
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const REPORT_TTL_MS = 7 * 24 * 3600 * 1000;
