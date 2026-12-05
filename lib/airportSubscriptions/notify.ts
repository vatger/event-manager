import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseEventAirports } from "@/lib/multiAirport/airportUtils";
import { publicUrl } from "@/lib/api/publicUrl";
import { sendUserNotifications } from "@/lib/notifications/sendUserNotifications";
import { DEADLINE_REMINDER_HOURS, deadlineReminderDue, pickRecipients } from "./rules";

const TAG = "[Airport-Abo]";

function formatDate(d: Date) {
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
}
function formatDateTime(d: Date) {
  return d.toLocaleString("de-DE", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin",
  });
}

/** Abonnenten der Flughäfen eines Events, ohne die, die sich schon gekümmert haben. */
async function recipientsFor(eventId: number, airports: string[]) {
  if (airports.length === 0) return new Map<number, string[]>();
  const [subscriptions, signups, absences] = await Promise.all([
    prisma.airportSubscription.findMany({
      where: { icao: { in: airports } },
      select: { userCID: true, icao: true },
    }),
    // Auch wieder abgemeldete Anmeldungen zählen: die Person kennt das Event.
    prisma.eventSignup.findMany({ where: { eventId }, select: { userCID: true } }),
    prisma.eventAbsence.findMany({ where: { eventId }, select: { userCID: true } }),
  ]);
  return pickRecipients(
    airports,
    subscriptions,
    [...signups, ...absences].map((r) => r.userCID),
  );
}

async function deliver(
  eventId: number,
  recipients: Map<number, string[]>,
  build: (matched: string[]) => { title: string; message: string },
) {
  if (recipients.size === 0) return 0;
  const users = await prisma.user.findMany({
    where: { cid: { in: [...recipients.keys()] } },
    select: { cid: true, emailNotificationsEnabled: true },
  });

  // Gleiche Flughafen-Kombination → gleicher Text → ein gemeinsamer Versand.
  const groups = new Map<string, typeof users>();
  for (const u of users) {
    const key = (recipients.get(u.cid) ?? []).join(",");
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }

  let delivered = 0;
  for (const [key, group] of groups) {
    const { title, message } = build(key.split(","));
    delivered += await sendUserNotifications(
      group,
      { title, message, eventId, linkUrl: publicUrl(`/events/${eventId}`), linkText: "Zum Event" },
      TAG,
    );
  }
  return delivered;
}

/**
 * Ein Event ist in die Anmeldung gegangen: Abonnenten seiner Flughäfen
 * informieren. Läuft pro Event genau einmal – wer das Event zuerst
 * „beansprucht“ (Statuswechsel oder Cron), verschickt.
 */
export async function notifySubscribersSignupOpen(eventId: number): Promise<number> {
  const now = new Date();
  const claimed = await prisma.event.updateMany({
    where: { id: eventId, status: "SIGNUP_OPEN", subscribersSignupNotifiedAt: null },
    data: { subscribersSignupNotifiedAt: now },
  });
  if (claimed.count === 0) return 0;

  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event || event.startTime <= now) return 0;
  // Anmeldeschluss schon vorbei: nichts mehr anzukündigen.
  if (event.signupDeadline && event.signupDeadline <= now) return 0;

  const airports = parseEventAirports(event.airports).map((a) => a.toUpperCase());
  const recipients = await recipientsFor(eventId, airports);
  const count = await deliver(eventId, recipients, (matched) => ({
    title: `Anmeldung offen: ${event.name}`,
    message:
      `Für ${event.name} am ${formatDate(event.startTime)} (${matched.join(", ")}) ist die Anmeldung jetzt offen.` +
      (event.signupDeadline ? ` Anmeldeschluss ist am ${formatDateTime(event.signupDeadline)}.` : "") +
      ` Du bekommst diese Nachricht, weil du ${matched.length > 1 ? "diese Flughäfen" : "diesen Flughafen"} abonniert hast.`,
  }));
  console.log(`${TAG} Anmeldestart Event ${eventId}: ${recipients.size} Abonnent(en), ${count} extern zugestellt`);
  return recipients.size;
}

/**
 * Kurz vor Anmeldeschluss: Abonnenten, die sich weder angemeldet noch
 * „nicht dabei“ gemeldet haben, noch einmal erinnern.
 */
export async function notifySubscribersDeadline(eventId: number): Promise<number> {
  const now = new Date();
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event || event.status !== "SIGNUP_OPEN" || event.subscribersDeadlineNotifiedAt) return 0;

  const due = deadlineReminderDue(event, now);
  if (due === "wait") return 0;

  const claimed = await prisma.event.updateMany({
    where: { id: eventId, subscribersDeadlineNotifiedAt: null },
    data: { subscribersDeadlineNotifiedAt: now },
  });
  if (claimed.count === 0 || due === "skip") return 0;

  const airports = parseEventAirports(event.airports).map((a) => a.toUpperCase());
  const recipients = await recipientsFor(eventId, airports);
  const count = await deliver(eventId, recipients, (matched) => ({
    title: `Anmeldeschluss naht: ${event.name}`,
    message:
      `Die Anmeldung für ${event.name} am ${formatDate(event.startTime)} (${matched.join(", ")}) ` +
      `schließt am ${formatDateTime(event.signupDeadline!)}. Melde dich an, wenn du dabei sein möchtest, ` +
      `oder gib Bescheid, dass du nicht kannst – dann erinnern wir dich nicht mehr.`,
  }));
  console.log(`${TAG} Anmeldeschluss Event ${eventId}: ${recipients.size} Abonnent(en), ${count} extern zugestellt`);
  return recipients.size;
}

/**
 * Cron: holt verpasste Anmeldestart-Nachrichten nach und verschickt fällige
 * Erinnerungen vor Anmeldeschluss.
 */
export async function runAirportSubscriptionJob() {
  const now = new Date();
  const horizon = new Date(now.getTime() + DEADLINE_REMINDER_HOURS * 3600_000);

  const [openMissed, deadlineDue] = await Promise.all([
    prisma.event.findMany({
      where: { status: "SIGNUP_OPEN", subscribersSignupNotifiedAt: null },
      select: { id: true },
    }),
    prisma.event.findMany({
      where: {
        status: "SIGNUP_OPEN",
        subscribersDeadlineNotifiedAt: null,
        signupDeadline: { gt: now, lte: horizon },
      },
      select: { id: true },
    }),
  ]);

  let signupOpenNotified = 0;
  for (const e of openMissed) signupOpenNotified += await notifySubscribersSignupOpen(e.id);
  let deadlineNotified = 0;
  for (const e of deadlineDue) deadlineNotified += await notifySubscribersDeadline(e.id);

  return { signupOpenNotified, deadlineNotified };
}

/**
 * Nach einer Statusänderung aufrufen: Ist das Event jetzt in der Anmeldung,
 * gehen die Nachrichten nach der Antwort raus – der Admin wartet nicht darauf.
 * Mehrfache Aufrufe schaden nicht, verschickt wird pro Event nur einmal.
 */
export function scheduleSignupOpenNotification(eventId: number, status: string) {
  if (status !== "SIGNUP_OPEN") return;
  after(async () => {
    try {
      await notifySubscribersSignupOpen(eventId);
    } catch (error) {
      // Kam der Fehler nach dem Beanspruchen, wird nicht wiederholt – lieber
      // eine verpasste als eine doppelte Nachricht.
      console.error(`${TAG} Anmeldestart-Benachrichtigung für Event ${eventId} fehlgeschlagen:`, error);
    }
  });
}
