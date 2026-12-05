import {
  getCachedUserEndorsements,
  getCachedUserFamiliarizations,
  getCachedUserSolos,
} from '@/lib/training/cacheService';
import { EndorsementService } from '@/lib/endorsements/endorsementService';
import { getRosterStatus } from '@/lib/loginMonitor/client';
import { AirportPolicy, DataSourceStatus, EligibilityData } from './types';
import { getMissingCoursesByLevel } from './courseService';
import { getAfisEndorsementStatus } from './afisService';

/**
 * Load all data needed by the eligibility engine.
 *  - Training-Cache: T1-Endorsements, Solos, Familiarisierungen
 *  - Login-Monitor: Roster, S1-Theory-Roster, Moodle-Kurse, AFIS-Endorsement
 *
 * Ist der Login-Monitor nicht konfiguriert oder nicht erreichbar, gelten die
 * großzügigen Standardwerte (im Roster, kein Theory-Roster, keine fehlenden
 * Kurse, AFIS unbekannt). `sources` hält fest, was tatsächlich geprüft wurde.
 */
export async function loadEligibilityData(
  user: { userCID: number; rating: number },
  policy: AirportPolicy
): Promise<EligibilityData> {
  const { userCID } = user;
  const [allEndorsements, rawSolos, rawFams, roster, courses, afis] = await Promise.all([
    getCachedUserEndorsements(userCID),
    getCachedUserSolos(userCID),
    getCachedUserFamiliarizations(userCID),
    getRosterStatus(userCID),
    getMissingCoursesByLevel(policy.airport, userCID),
    getAfisEndorsementStatus(user, policy),
  ]);

  const endorsements = EndorsementService.getEndorsementsForAirport(
    allEndorsements,
    policy.airport,
    policy.fir
  );

  const relevantSoloPositions = EndorsementService.getEndorsementsForAirport(
    rawSolos.map((s) => s.position),
    policy.airport,
    policy.fir
  );

  const famsMap = (rawFams as { familiarizations: Record<string, string[]> }).familiarizations ?? {};
  const famsForFir: string[] = policy.fir ? (famsMap[policy.fir] ?? []) : [];

  const rosterSource: DataSourceStatus = roster.status === 'ok' ? 'live' : roster.status;
  const isOnRoster = roster.status === 'ok' ? roster.value.onRoster : true;
  const isS1TheoryOnly = roster.status === 'ok' ? roster.value.onS1TheoryRoster : false;

  return {
    endorsements,
    allEndorsements,
    solos: rawSolos,
    relevantSoloPositions,
    famsForFir,
    isOnRoster,
    isS1TheoryOnly,
    afisEndorsement: afis.afisEndorsement,
    missingCourses: courses.missing,
    sources: {
      roster: rosterSource,
      courses: courses.status,
      afis: afis.source,
    },
  };
}
