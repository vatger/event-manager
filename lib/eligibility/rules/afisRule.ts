import { RuleInput, RuleResult, levelRank } from '../types';

/**
 * AFIS / T2 Endorsement Rule.
 * At AFIS airports (gcapStatus === "AFIS") the AFIS station and every level below it
 * require the EDXX_AFIS endorsement. APP and CTR are not AFIS positions.
 *
 * The status comes from the Login-Monitor (see afisService):
 *   - granted → allowed
 *   - missing → blocked
 *   - unknown → allowed, but flagged as not verified so the roster editor sees it
 */
export function afisRule(input: RuleInput): RuleResult {
  const { level, policy, data } = input;

  if (!policy.requiresAfis) {
    return { allowed: true };
  }

  if (levelRank(level) > levelRank(policy.afisLevel ?? 'TWR')) {
    return { allowed: true };
  }

  switch (data.afisEndorsement) {
    case 'granted':
    case 'notRequired':
      return { allowed: true };
    case 'missing':
      return { allowed: false, blockReason: 'AFIS Endorsement fehlt' };
    default:
      return { allowed: true, restriction: 'AFIS Endorsement (nicht verifiziert)' };
  }
}
