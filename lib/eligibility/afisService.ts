import { checkStation, LoginMonitorResult, StationCheck } from '@/lib/loginMonitor/client';
import { AfisEndorsementStatus, AirportPolicy, DataSourceStatus } from './types';

/**
 * Meldung des Login-Monitors, wenn genau das AFIS-Endorsement fehlt
 * ("You need an AFIS endorsement to control EDXY_TWR.").
 */
const AFIS_MISSING_PATTERN = /AFIS endorsement/i;

/**
 * Liest das AFIS-Endorsement aus einer Login-Monitor-Prüfung der AFIS-Station.
 *
 * Der Login-Monitor hat keinen eigenen T2-Endpunkt. /api/check prüft aber für
 * AFIS-Stationen das EDXX_AFIS-Endorsement aus dem VATEUD-Core, und zwar als
 * letzten Schritt nach Roster, Familiarisierung, Rating und Kursen:
 *   - may_control = true            → Endorsement vorhanden
 *   - Ablehnung mit AFIS-Begründung → Endorsement fehlt
 *   - andere Ablehnung              → unbekannt (die Prüfung kam nicht bis AFIS;
 *                                     den eigentlichen Grund prüfen die übrigen Regeln)
 */
export function interpretAfisCheck(result: LoginMonitorResult<StationCheck>): {
  afisEndorsement: AfisEndorsementStatus;
  source: DataSourceStatus;
} {
  if (result.status !== 'ok') return { afisEndorsement: 'unknown', source: result.status };
  if (result.value.mayControl) return { afisEndorsement: 'granted', source: 'live' };
  if (AFIS_MISSING_PATTERN.test(result.value.reason)) {
    return { afisEndorsement: 'missing', source: 'live' };
  }
  return { afisEndorsement: 'unknown', source: 'live' };
}

export async function getAfisEndorsementStatus(
  user: { userCID: number; rating: number },
  policy: AirportPolicy
): Promise<{ afisEndorsement: AfisEndorsementStatus; source: DataSourceStatus }> {
  if (!policy.requiresAfis || !policy.afisStation) {
    return { afisEndorsement: 'notRequired', source: 'notRequired' };
  }
  const result = await checkStation(user.userCID, user.rating, policy.afisStation);
  return interpretAfisCheck(result);
}
