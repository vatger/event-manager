import { prisma } from "@/lib/prisma";

export interface UserNotificationTarget {
  cid: number;
  emailNotificationsEnabled: boolean | null;
}

export interface UserNotificationContent {
  title: string;
  message: string;
  eventId?: number;
  linkUrl: string;
  linkText: string;
}

/** Gleichzeitige Anfragen an die VATGER-API – bei vielen Abonnenten nicht alle auf einmal. */
const EXTERNAL_CONCURRENCY = 10;

/**
 * Benachrichtigt Nutzer im Eventmanager (Glocke) und über die VATGER-API –
 * per Mail, wenn eingeschaltet, sonst als Forum-Ping.
 * @returns Anzahl der extern erfolgreich zugestellten Nachrichten
 */
export async function sendUserNotifications(
  users: UserNotificationTarget[],
  content: UserNotificationContent,
  logTag = "[Notify]",
): Promise<number> {
  if (users.length === 0) return 0;

  try {
    await prisma.notification.createMany({
      data: users.map((u) => ({
        userCID: u.cid,
        eventId: content.eventId ?? null,
        type: "EVENT" as const,
        title: content.title,
        message: content.message,
        data: { link: content.linkUrl, ...(content.eventId ? { eventId: content.eventId } : {}) },
      })),
    });
  } catch (error) {
    console.error(`${logTag} In-App-Benachrichtigungen fehlgeschlagen:`, error);
  }

  const api = process.env.VATGER_API;
  const token = process.env.VATGER_API_TOKEN;
  if (!api || !token) {
    console.warn(`${logTag} VATGER_API nicht konfiguriert – nur In-App-Benachrichtigungen`);
    return 0;
  }

  let delivered = 0;
  for (let i = 0; i < users.length; i += EXTERNAL_CONCURRENCY) {
    const batch = users.slice(i, i + EXTERNAL_CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(async (u) => {
        const res = await fetch(`${api}/${u.cid}/send_notification`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            title: content.title,
            message: content.message,
            source_name: "Eventsystem",
            link_text: content.linkText,
            link_url: content.linkUrl,
            ...(u.emailNotificationsEnabled ? {} : { via: "board.ping" }),
          }),
        });
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      }),
    );
    results.forEach((r, idx) => {
      if (r.status === "fulfilled") delivered++;
      else console.error(`${logTag} VATGER-API für ${batch[idx].cid} fehlgeschlagen:`, r.reason);
    });
  }
  return delivered;
}
