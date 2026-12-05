import { RuleInput, RuleResult } from '../types';

/**
 * Roster Gatekeeper Rule.
 * If the user is not on the active roster, all levels are blocked.
 * Roster membership comes from the Login-Monitor; if it is unavailable the user counts as on the roster.
 */
export function rosterRule(input: RuleInput): RuleResult {
  if (!input.data.isOnRoster) {
    return { allowed: false, blockReason: 'nicht im Roster' };
  }
  return { allowed: true };
}
