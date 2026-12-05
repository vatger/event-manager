import { RuleInput, RuleResult, levelRank } from '../types';

/** VATSIM-Ratingwert für S1 */
const S1 = 2;

/**
 * S1-Theory Rule.
 * Controllers on the S1-theory-only roster (Login-Monitor) who hold an S1 rating may only
 * staff stations flagged s1_theory in the datahub. Like the Login-Monitor, the rule only
 * applies together with the S1 rating – the theory roster alone decides nothing.
 * Per level: blocked when the airport has no s1_theory station or the level exceeds it.
 */
export function s1TheoryRule(input: RuleInput): RuleResult {
  const { data, policy, level, user } = input;

  if (!data.isS1TheoryOnly || user.rating !== S1) {
    return { allowed: true };
  }

  if (!policy.s1TheoryMaxLevel) {
    return { allowed: false, blockReason: 'S1 Theory only – kein Zugang zu diesem Airport' };
  }

  if (levelRank(level) > levelRank(policy.s1TheoryMaxLevel)) {
    return {
      allowed: false,
      blockReason: `S1 Theory only – max. ${policy.s1TheoryMaxLevel}`,
    };
  }

  return { allowed: true };
}
