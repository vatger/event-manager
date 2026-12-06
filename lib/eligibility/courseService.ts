import { getCourseStatus } from '@/lib/loginMonitor/client';
import { AirportLevel, DataSourceStatus } from './types';

const COURSES_JSON_URL =
  'https://raw.githubusercontent.com/VATGER-ATD/required-courses/main/courses.json';

/** In-memory cache for the required-courses JSON (10-minute TTL, matching the Python login-monitor). */
let cachedCoursesJson: CourseEntry[] | null = null;
let coursesCacheExpiry = 0;
const COURSES_CACHE_TTL_MS = 10 * 60 * 1000;

interface RequiredCourse {
  name: string;
  /** Full moodle URL, e.g. "https://moodle.vatsim-germany.org/mod/quiz/view.php?id=1269" */
  link: string;
}

interface CourseEntry {
  station: string;
  courses: RequiredCourse[];
  fir: string;
}

/** Nur für die Kursnamen – ob sie bestanden sind, sagt der Login-Monitor. */
async function fetchCoursesJson(): Promise<CourseEntry[]> {
  if (cachedCoursesJson && Date.now() < coursesCacheExpiry) return cachedCoursesJson;

  const res = await fetch(COURSES_JSON_URL);
  if (!res.ok) throw new Error(`Failed to fetch required-courses JSON: ${res.status}`);

  cachedCoursesJson = (await res.json()) as CourseEntry[];
  coursesCacheExpiry = Date.now() + COURSES_CACHE_TTL_MS;
  return cachedCoursesJson;
}

/**
 * Kursnamen je Station aus der required-courses-Liste, z. B. { "EDDF_TWR": ["Frankfurt TWR"] }.
 * Liefert null, wenn die Liste nicht abrufbar ist.
 */
export async function getRequiredCourseNames(): Promise<Record<string, string[]> | null> {
  try {
    const entries = await fetchCoursesJson();
    const byStation: Record<string, string[]> = {};
    for (const e of entries) {
      byStation[e.station.toUpperCase()] = e.courses.map((c) => c.name).filter(Boolean);
    }
    return byStation;
  } catch (err) {
    console.warn('[courses] required-courses JSON nicht abrufbar:', err);
    return null;
  }
}

/** Ebene einer Station anhand des Suffixes; DEP zählt wie im Login-Monitor als APP. */
function levelOfStation(station: string): AirportLevel | null {
  const suffix = station.split('_').at(-1);
  switch (suffix) {
    case 'DEL':
    case 'GND':
    case 'TWR':
    case 'APP':
    case 'CTR':
      return suffix;
    case 'DEP':
      return 'APP';
    default:
      return null;
  }
}

export interface MissingCoursesResult {
  status: DataSourceStatus;
  /** Namen der noch fehlenden Kurse je Ebene; leer, wenn alles bestanden oder unbekannt */
  missing: Partial<Record<AirportLevel, string[]>>;
}

/**
 * Fehlende Moodle-Kurse eines Controllers für einen Flughafen, je Ebene.
 *
 * Der Login-Monitor meldet je Station aus der required-courses-Liste, ob alle
 * Kurse bestanden sind. Eine Station gehört wie im Login-Monitor (split_compare)
 * zum Flughafen, wenn Präfix und Suffix passen: "EDDF_N_APP" zählt für EDDF/APP.
 *
 * Ist der Login-Monitor nicht konfiguriert oder nicht erreichbar, werden keine
 * Kurse gemeldet – der Status sagt dann, dass das nicht geprüft wurde.
 */
export async function getMissingCoursesByLevel(
  airport: string,
  userCID: number
): Promise<MissingCoursesResult> {
  const status = await getCourseStatus(userCID);
  if (status.status !== 'ok') {
    return { status: status.status, missing: {} };
  }

  const icao = airport.toUpperCase();
  const unmet = status.value.filter(
    (s) => !s.courseRequirementsMet && s.station.split('_')[0] === icao
  );
  if (unmet.length === 0) return { status: 'live', missing: {} };

  // Kursnamen sind nur Beiwerk: Fehlt die Liste, nennen wir die Station.
  let entries: CourseEntry[] = [];
  try {
    entries = await fetchCoursesJson();
  } catch (err) {
    console.warn('[courses] required-courses JSON nicht abrufbar:', err);
  }

  const missing: Partial<Record<AirportLevel, string[]>> = {};
  for (const s of unmet) {
    const level = levelOfStation(s.station);
    if (!level) continue;
    const entry = entries.find((e) => e.station.toUpperCase() === s.station);
    const names = entry?.courses.map((c) => c.name).filter(Boolean) ?? [];
    const list = (missing[level] ??= []);
    for (const name of names.length > 0 ? names : [`Moodle-Kurse für ${s.station}`]) {
      if (!list.includes(name)) list.push(name);
    }
  }

  return { status: 'live', missing };
}
