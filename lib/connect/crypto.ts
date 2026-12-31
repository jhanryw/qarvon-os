// AES-256-GCM. O contexto (AAD) amarra o segredo à empresa/recurso: copiar o texto cifrado para outra linha não decifra.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { AppError } from "@/lib/errors";
import { connectEnv } from "@/lib/connect/env";

function key(secret = connectEnv().encryptionKey): Buffer {
  if (secret.length < 32) throw new AppError("CONFIGURATION_ERROR", "CONNECT_ENCRYPTION_KEY ausente ou com menos de 32 caracteres.");
  return createHash("sha256").update(secret).digest();
}

export function encrypt(plain: string, context: string, secret?: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(secret), iv);
  c.setAAD(Buffer.from(context));
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), data]).toString("base64")}`;
}

export function decrypt(value: string, context: string, secret?: string): string {
  try {
    const raw = Buffer.from(value.replace(/^v1:/, ""), "base64");
    const d = createDecipheriv("aes-256-gcm", key(secret), raw.subarray(0, 12));
    d.setAAD(Buffer.from(context));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("ENCRYPTION_ERROR", "Não foi possível decifrar a credencial. Reconecte.");
  }
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const hmac = (value: string | Buffer, secret: string) => createHmac("sha256", secret).update(value).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
