import "server-only";
import webpush from "web-push";

export interface VapidConfig { publicKey: string; privateKey: string; subject: string }
export function vapidConfig(): VapidConfig | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

/** devolve o status HTTP do serviço de push; 0 = falha de rede */
export async function sendPush(config: VapidConfig, sub: { endpoint: string; p256dh: string; auth: string }, data: object, urgent: boolean): Promise<number> {
  try {
    const result = await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(data),
      { vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey }, TTL: 24 * 3600, urgency: urgent ? "high" : "normal", timeout: 10_000 });
    return result.statusCode;
  } catch (error) {
    return (error as { statusCode?: number }).statusCode ?? 0;
  }
}
