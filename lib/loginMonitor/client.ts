/**
 * Client für die Schnittstellen des VATGER Login-Monitors
 * (https://github.com/vatger/login-monitor, öffentlich als canistaffit.vatger.de).
 *
 * Der Login-Monitor liefert die Daten, die der Eligibility-Engine bisher fehlten:
 *   - GET /api/rosters/{cid}        → Roster und S1-Theory-Roster
 *   - GET /api/course-status/{cid}  → Moodle-Kurse je Station erfüllt oder nicht
 *   - GET /api/check                → vollständige Prüfung einer einzelnen Station
 *                                     (wird für das AFIS-Endorsement genutzt)
 *
 * Alle Endpunkte erwarten das gemeinsame API_TOKEN als Query-Parameter `token`.
 *
 * Fehler werden nie geworfen: Jede Funktion liefert ein LoginMonitorResult, damit
 * ein ausgefallener Login-Monitor nicht den ganzen Eventmanager mitreißt. Ob ein
 * Ausfall großzügig oder streng behandelt wird, entscheidet der Aufrufer.
 */

export type LoginMonitorResult<T> =
  | { status: 'ok'; value: T }
  /** LOGIN_MONITOR_API_URL oder LOGIN_MONITOR_API_TOKEN ist nicht gesetzt */
  | { status: 'disabled' }
  /** Netzwerkfehler, Timeout, HTTP-Fehler (z. B. 503) oder unerwartete Antwort */
  | { status: 'unavailable'; error: string };

export interface RosterStatus {
  onRoster: boolean;
  onS1TheoryRoster: boolean;
}

export interface StationCourseStatus {
  /** Station aus der required-courses-Liste, z. B. "EDLW_TWR" */
  station: string;
  courseRequirementsMet: boolean;
}

export interface RequiredCourse {
  name: string;
  link: string;
}

export interface StationCheck {
  mayControl: boolean;
  reason: string;
  requiredCourses: RequiredCourse[];
  solo: { expiry: string; maxDays: number } | null;
}

/** Wie lange erfolgreiche Antworten wiederverwendet werden. */
const SUCCESS_TTL_MS = 10 * 60 * 1000;
/** Nach einem Fehler wird der Login-Monitor so lange nicht erneut gefragt. */
const FAILURE_TTL_MS = 60 * 1000;
/** Erste Kursabfragen brauchen viele Moodle-Aufrufe und dürfen länger dauern. */
const DEFAULT_TIMEOUT_MS = 5_000;
const COURSE_TIMEOUT_MS = 15_000;

interface CacheEntry {
  expires: number;
  promise: Promise<LoginMonitorResult<unknown>>;
}

const cache = new Map<string, CacheEntry>();

function getConfig(): { baseUrl: string; token: string } | null {
  const baseUrl = process.env.LOGIN_MONITOR_API_URL?.trim();
  const token = process.env.LOGIN_MONITOR_API_TOKEN?.trim();
  if (!baseUrl || !token) return null;
  return { baseUrl: baseUrl.replace(/\/+$/, ''), token };
}

export function isLoginMonitorConfigured(): boolean {
  return getConfig() !== null;
}

/** Leert den Cache – für Tests und nach einem manuellen Cache-Refresh. */
export function clearLoginMonitorCache(): void {
  cache.clear();
}

/**
 * Holt JSON vom Login-Monitor, mit Cache und Zusammenlegung gleichzeitiger Anfragen.
 * Der Token steht in der URL; deshalb wird die URL nie geloggt.
 */
function request<T>(
  cacheKey: string,
  path: string,
  params: Record<string, string>,
  parse: (body: unknown) => T,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<LoginMonitorResult<T>> {
  const config = getConfig();
  if (!config) return Promise.resolve({ status: 'disabled' });

  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > now) return hit.promise as Promise<LoginMonitorResult<T>>;

  const promise = (async (): Promise<LoginMonitorResult<T>> => {
    const query = new URLSearchParams({ ...params, token: config.token });
    try {
      const res = await fetch(`${config.baseUrl}${path}?${query}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
      });
      if (!res.ok) return { status: 'unavailable', error: `HTTP ${res.status} von ${path}` };
      return { status: 'ok', value: parse(await res.json()) };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { status: 'unavailable', error: `${path}: ${message}` };
    }
  })();

  // Bis zur Antwort gilt der Eintrag als frisch, damit parallele Aufrufe ihn teilen.
  const entry: CacheEntry = { expires: Number.POSITIVE_INFINITY, promise };
  cache.set(cacheKey, entry);
  promise.then((result) => {
    if (cache.get(cacheKey) !== entry) return;
    if (result.status === 'ok') {
      entry.expires = Date.now() + SUCCESS_TTL_MS;
    } else {
      console.warn(`[login-monitor] ${result.status === 'unavailable' ? result.error : result.status}`);
      entry.expires = Date.now() + FAILURE_TTL_MS;
    }
  });
  return promise;
}

function fail(what: string): never {
  throw new Error(`Unerwartete Antwort (${what})`);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function parseRosterStatus(body: unknown): RosterStatus {
  if (!isObject(body)) fail('rosters');
  const { on_roster, on_s1_theory_roster } = body;
  if (typeof on_roster !== 'boolean' || typeof on_s1_theory_roster !== 'boolean') fail('rosters');
  return { onRoster: on_roster, onS1TheoryRoster: on_s1_theory_roster };
}

export function parseCourseStatus(body: unknown): StationCourseStatus[] {
  if (!isObject(body) || !Array.isArray(body.stations)) fail('course-status');
  return body.stations.map((s: unknown) => {
    if (!isObject(s) || typeof s.station !== 'string' || typeof s.course_requirements_met !== 'boolean') {
      fail('course-status');
    }
    return { station: s.station.toUpperCase(), courseRequirementsMet: s.course_requirements_met };
  });
}

export function parseStationCheck(body: unknown): StationCheck {
  if (!isObject(body) || typeof body.may_control !== 'boolean') fail('check');
  const courses = Array.isArray(body.required_courses) ? body.required_courses : [];
  const solo = isObject(body.solo)
    ? { expiry: String(body.solo.expiry), maxDays: Number(body.solo.max_days) }
    : null;
  return {
    mayControl: body.may_control,
    reason: typeof body.reason === 'string' ? body.reason : '',
    requiredCourses: courses
      .filter(isObject)
      .map((c) => ({ name: String(c.name ?? ''), link: String(c.link ?? '') })),
    solo,
  };
}

/** Ist der Controller im Roster bzw. im S1-Theory-Roster? */
export function getRosterStatus(cid: number): Promise<LoginMonitorResult<RosterStatus>> {
  return request(`rosters:${cid}`, `/api/rosters/${cid}`, {}, parseRosterStatus);
}

/**
 * Moodle-Kursstatus des Controllers für alle Stationen der required-courses-Liste.
 * Stationen ohne Kurspflicht kommen nicht vor.
 */
export function getCourseStatus(cid: number): Promise<LoginMonitorResult<StationCourseStatus[]>> {
  return request(
    `course-status:${cid}`,
    `/api/course-status/${cid}`,
    {},
    parseCourseStatus,
    COURSE_TIMEOUT_MS
  );
}

/** Vollständige Login-Monitor-Prüfung einer Station, wie bei canistaffit.vatger.de. */
export function checkStation(
  cid: number,
  rating: number,
  stationName: string
): Promise<LoginMonitorResult<StationCheck>> {
  const station = stationName.toUpperCase();
  return request(
    `check:${cid}:${rating}:${station}`,
    '/api/check',
    { user_id: String(cid), rating: String(rating), station_name: station },
    parseStationCheck
  );
}
