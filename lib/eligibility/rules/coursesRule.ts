import { RuleInput, RuleResult } from '../types';

/**
 * Required Courses Rule.
 * If mandatory Moodle courses for the requested level are not passed (Login-Monitor),
 * a restriction string is added, but the level is NOT blocked.
 * Soft enforcement: the controller can still pass the course before the event,
 * and the roster editor sees the outstanding course as a restriction.
 */
export function coursesRule(input: RuleInput): RuleResult {
  const { level, data } = input;

  const missing = data.missingCourses[level] ?? [];
  if (missing.length > 0) {
    return {
      allowed: true,
      restriction: `Moodle-Kurs offen: ${missing.join(', ')}`,
    };
  }

  return { allowed: true };
}
