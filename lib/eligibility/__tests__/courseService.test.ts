import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/loginMonitor/client', () => ({ getCourseStatus: vi.fn() }));

import { getCourseStatus } from '@/lib/loginMonitor/client';
import { getMissingCoursesByLevel } from '../courseService';

const courseStatus = vi.mocked(getCourseStatus);

const COURSES_JSON = [
  {
    station: 'EDDF_TWR',
    fir: 'EDGG',
    courses: [{ name: 'Frankfurt TWR', link: 'https://moodle.example/mod/quiz/view.php?id=1' }],
  },
  {
    station: 'EDDF_N_APP',
    fir: 'EDGG',
    courses: [{ name: 'Frankfurt APP', link: 'https://moodle.example/mod/quiz/view.php?id=2' }],
  },
];

describe('getMissingCoursesByLevel', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response(JSON.stringify(COURSES_JSON)));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ordnet offene Kurse den Ebenen des Flughafens zu (DEP/APP wie im Login-Monitor)', async () => {
    courseStatus.mockResolvedValueOnce({
      status: 'ok',
      value: [
        { station: 'EDDF_TWR', courseRequirementsMet: false },
        { station: 'EDDF_N_APP', courseRequirementsMet: false },
        { station: 'EDDF_GND', courseRequirementsMet: true },
        { station: 'EDDM_TWR', courseRequirementsMet: false },
      ],
    });

    expect(await getMissingCoursesByLevel('eddf', 1234567)).toEqual({
      status: 'live',
      missing: { TWR: ['Frankfurt TWR'], APP: ['Frankfurt APP'] },
    });
  });

  it('meldet nichts, wenn alle Kurse bestanden sind', async () => {
    courseStatus.mockResolvedValueOnce({
      status: 'ok',
      value: [{ station: 'EDDF_TWR', courseRequirementsMet: true }],
    });

    expect(await getMissingCoursesByLevel('EDDF', 1)).toEqual({ status: 'live', missing: {} });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('nennt die Station, wenn die Kursliste nicht abrufbar ist', async () => {
    vi.resetModules();
    const { getMissingCoursesByLevel: fresh } = await import('../courseService');
    const { getCourseStatus: freshStatus } = await import('@/lib/loginMonitor/client');
    vi.mocked(freshStatus).mockResolvedValueOnce({
      status: 'ok',
      value: [{ station: 'EDDF_TWR', courseRequirementsMet: false }],
    });
    fetchMock.mockResolvedValueOnce(new Response('kaputt', { status: 500 }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await fresh('EDDF', 1)).toEqual({
      status: 'live',
      missing: { TWR: ['Moodle-Kurse für EDDF_TWR'] },
    });
  });

  it('gibt den Status weiter, wenn der Login-Monitor fehlt', async () => {
    courseStatus.mockResolvedValueOnce({ status: 'unavailable', error: 'HTTP 503' });
    expect(await getMissingCoursesByLevel('EDDF', 1)).toEqual({ status: 'unavailable', missing: {} });

    courseStatus.mockResolvedValueOnce({ status: 'disabled' });
    expect(await getMissingCoursesByLevel('EDDF', 1)).toEqual({ status: 'disabled', missing: {} });
  });
});
