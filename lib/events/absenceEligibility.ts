import { prisma } from "@/lib/prisma";
import { GroupService } from "@/lib/endorsements/groupService";
import { parseEventAirports } from "@/lib/multiAirport";
import { getRatingValue } from "@/utils/ratingToValue";

/**
 * Darf sich jemand für ein Event als N/A melden?
 *
 * Nur wer bei dem Event grundsätzlich mithelfen könnte: Die N/A-Meldung sagt
 * dem Eventteam „ich hätte gekonnt, kann aber nicht“. Meldungen von Lotsen
 * ohne passende Freigabe wären Rauschen in dieser Liste.
 *
 * Maßstab ist derselbe wie beim „Kann ich lotsen?“-Icon der Eventkarte: Für
 * mindestens einen Airport des Events ergibt die Eligibility Engine eine
 * Gruppe. Das Rating kommt aus der Datenbank, nicht aus der Session.
 */
export async function isEligibleForEvent(
  cid: number,
  event: { airports: unknown; firCode: string | null }
): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { cid }, select: { rating: true } });
  if (!user || user.rating === "OBS") return false;

  const airports = parseEventAirports(event.airports);
  for (const airport of airports) {
    const result = await GroupService.getControllerGroup({
      user: { userCID: cid, rating: getRatingValue(user.rating) },
      event: { airport, fir: event.firCode ?? undefined },
    });
    if (result.group) return true;
  }
  return false;
}
