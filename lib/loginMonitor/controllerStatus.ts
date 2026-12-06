import { getRequiredCourseNames } from '@/lib/eligibility/courseService';
import { DataSourceStatus } from '@/lib/eligibility/types';
import { getCourseStatus, getRosterStatus } from './client';

export type ControllerRosterInfo =
  | { status: 'live'; onRoster: boolean; onS1TheoryRoster: boolean }
  | { status: Exclude<DataSourceStatus, 'live' | 'notRequired'> };

export interface ControllerStationCourses {
  /** Station aus der required-courses-Liste, z. B. "EDDF_TWR" */
  station: string;
  /** Alle Pflichtkurse der Station bestanden */
  met: boolean;
  /** Namen der Pflichtkurse dieser Station (leer, wenn die Liste fehlt) */
  courses: string[];
}

export type ControllerCourseInfo =
  | { status: 'live'; stations: ControllerStationCourses[] }
  | { status: Exclude<DataSourceStatus, 'live' | 'notRequired'> };

export interface ControllerLoginMonitorInfo {
  roster: ControllerRosterInfo;
  courses: ControllerCourseInfo;
}

/**
 * Login-Monitor-Daten eines Controllers für die Controller-Info-Seite:
 * Roster, S1-Theory-Roster und Moodle-Kursstatus je Station.
 * Bestandene Stationen kommen zuerst, sonst alphabetisch.
 */
export async function getControllerLoginMonitorInfo(cid: number): Promise<ControllerLoginMonitorInfo> {
  const [roster, courses] = await Promise.all([getRosterStatus(cid), getCourseStatus(cid)]);

  const rosterInfo: ControllerRosterInfo =
    roster.status === 'ok'
      ? { status: 'live', ...roster.value }
      : { status: roster.status };

  if (courses.status !== 'ok') {
    return { roster: rosterInfo, courses: { status: courses.status } };
  }

  const names = (await getRequiredCourseNames()) ?? {};
  const stations = courses.value
    .map((s) => ({
      station: s.station,
      met: s.courseRequirementsMet,
      courses: names[s.station] ?? [],
    }))
    .sort((a, b) => Number(b.met) - Number(a.met) || a.station.localeCompare(b.station));

  return { roster: rosterInfo, courses: { status: 'live', stations } };
}
