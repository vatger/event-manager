import { describe, expect, it, vi } from 'vitest';

vi.mock('../client', () => ({ getRosterStatus: vi.fn(), getCourseStatus: vi.fn() }));
vi.mock('@/lib/eligibility/courseService', () => ({ getRequiredCourseNames: vi.fn() }));

import { getCourseStatus, getRosterStatus } from '../client';
import { getRequiredCourseNames } from '@/lib/eligibility/courseService';
import { getControllerLoginMonitorInfo } from '../controllerStatus';

describe('getControllerLoginMonitorInfo', () => {
  it('liefert Roster und Kursstatus mit Kursnamen, bestandene Stationen zuerst', async () => {
    vi.mocked(getRosterStatus).mockResolvedValueOnce({
      status: 'ok',
      value: { onRoster: true, onS1TheoryRoster: true },
    });
    vi.mocked(getCourseStatus).mockResolvedValueOnce({
      status: 'ok',
      value: [
        { station: 'EDLW_TWR', courseRequirementsMet: true },
        { station: 'EDDG_TWR', courseRequirementsMet: false },
        { station: 'EDDN_GND', courseRequirementsMet: false },
      ],
    });
    vi.mocked(getRequiredCourseNames).mockResolvedValueOnce({
      EDDG_TWR: ['EDDG TWR', 'EDDG GND'],
      EDLW_TWR: ['EDLW TWR'],
    });

    expect(await getControllerLoginMonitorInfo(1)).toEqual({
      roster: { status: 'live', onRoster: true, onS1TheoryRoster: true },
      courses: {
        status: 'live',
        stations: [
          { station: 'EDLW_TWR', met: true, courses: ['EDLW TWR'] },
          { station: 'EDDG_TWR', met: false, courses: ['EDDG TWR', 'EDDG GND'] },
          { station: 'EDDN_GND', met: false, courses: [] },
        ],
      },
    });
  });

  it('meldet einen ausgefallenen oder abgeschalteten Login-Monitor je Teil', async () => {
    vi.mocked(getRosterStatus).mockResolvedValueOnce({ status: 'disabled' });
    vi.mocked(getCourseStatus).mockResolvedValueOnce({ status: 'unavailable', error: 'HTTP 503' });

    expect(await getControllerLoginMonitorInfo(1)).toEqual({
      roster: { status: 'disabled' },
      courses: { status: 'unavailable' },
    });
  });
});
