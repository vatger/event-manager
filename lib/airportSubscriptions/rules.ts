/**
 * Reine Regeln der Flughafen-Abos – ohne Datenbank, damit sie testbar bleiben.
 */

/** So lange vor Anmeldeschluss geht die Erinnerung an Abonnenten raus. */
export const DEADLINE_REMINDER_HOURS = 48;

/**
 * Lag die Nachricht zum Anmeldestart erst so kurz zurück, entfällt die
 * Erinnerung vor Anmeldeschluss – zwei Nachrichten am selben Tag wären Spam.
 */
export const MIN_GAP_AFTER_SIGNUP_NOTICE_HOURS = 12;

const ICAO = /^[A-Z]{4}$/;

/** ICAO-Codes vereinheitlichen: groß, ohne Leerzeichen, nur gültige, ohne Doppelte. */
export function normalizeIcaoList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const code = raw.trim().toUpperCase();
    if (ICAO.test(code)) out.add(code);
  }
  return [...out].sort();
}

export interface SubscriptionRow {
  userCID: number;
  icao: string;
}

/**
 * Wer bekommt eine Nachricht, und zu welchen Flughäfen des Events?
 * Ein Nutzer mit mehreren passenden Abos bekommt trotzdem nur eine Nachricht.
 * Ausgenommen sind alle, die sich schon gekümmert haben (angemeldet, wieder
 * abgemeldet oder „nicht dabei“ gemeldet).
 */
export function pickRecipients(
  eventAirports: string[],
  subscriptions: SubscriptionRow[],
  excludedCIDs: Iterable<number>,
): Map<number, string[]> {
  const airports = new Set(eventAirports.map((a) => a.toUpperCase()));
  const excluded = new Set(excludedCIDs);
  const result = new Map<number, string[]>();
  for (const s of subscriptions) {
    const icao = s.icao.toUpperCase();
    if (!airports.has(icao) || excluded.has(s.userCID)) continue;
    const list = result.get(s.userCID) ?? [];
    if (!list.includes(icao)) list.push(icao);
    result.set(s.userCID, list);
  }
  for (const list of result.values()) list.sort();
  return result;
}

/** Soll die Erinnerung vor Anmeldeschluss für dieses Event jetzt verschickt werden? */
export function deadlineReminderDue(
  event: { signupDeadline: Date | null; subscribersSignupNotifiedAt: Date | null },
  now: Date,
): "send" | "skip" | "wait" {
  if (!event.signupDeadline || event.signupDeadline <= now) return "skip";
  const windowStart = new Date(event.signupDeadline.getTime() - DEADLINE_REMINDER_HOURS * 3600_000);
  if (now < windowStart) return "wait";
  const notified = event.subscribersSignupNotifiedAt;
  if (notified && now.getTime() - notified.getTime() < MIN_GAP_AFTER_SIGNUP_NOTICE_HOURS * 3600_000) {
    return "skip";
  }
  return "send";
}
