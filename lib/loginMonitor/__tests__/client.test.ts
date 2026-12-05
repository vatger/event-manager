import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkStation,
  clearLoginMonitorCache,
  getCourseStatus,
  getRosterStatus,
  isLoginMonitorConfigured,
} from '../client';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Login-Monitor-Client', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    clearLoginMonitorCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('LOGIN_MONITOR_API_URL', 'https://canistaffit.example/');
    vi.stubEnv('LOGIN_MONITOR_API_TOKEN', 'geheim');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('ist ohne URL oder Token abgeschaltet und fragt nichts an', async () => {
    vi.stubEnv('LOGIN_MONITOR_API_TOKEN', '');
    expect(isLoginMonitorConfigured()).toBe(false);
    expect(await getRosterStatus(1234567)).toEqual({ status: 'disabled' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('liest den Roster-Status und hängt den Token als Query-Parameter an', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ user_id: 1234567, on_roster: true, on_s1_theory_roster: false })
    );

    const result = await getRosterStatus(1234567);

    expect(result).toEqual({ status: 'ok', value: { onRoster: true, onS1TheoryRoster: false } });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://canistaffit.example/api/rosters/1234567');
    expect(url.searchParams.get('token')).toBe('geheim');
  });

  it('liest den Kursstatus je Station', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        user_id: 1234567,
        stations: [
          { station: 'EDLW_TWR', course_requirements_met: true },
          { station: 'eddg_twr', course_requirements_met: false },
        ],
      })
    );

    expect(await getCourseStatus(1234567)).toEqual({
      status: 'ok',
      value: [
        { station: 'EDLW_TWR', courseRequirementsMet: true },
        { station: 'EDDG_TWR', courseRequirementsMet: false },
      ],
    });
  });

  it('übergibt CID, Rating und Station an /api/check', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        may_control: false,
        reason: 'You need an AFIS endorsement to control EDXY_TWR.',
        required_courses: [],
        solo: null,
      })
    );

    const result = await checkStation(1234567, 3, 'edxy_twr');

    expect(result).toEqual({
      status: 'ok',
      value: {
        mayControl: false,
        reason: 'You need an AFIS endorsement to control EDXY_TWR.',
        requiredCourses: [],
        solo: null,
      },
    });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toBe('/api/check');
    expect(url.searchParams.get('user_id')).toBe('1234567');
    expect(url.searchParams.get('rating')).toBe('3');
    expect(url.searchParams.get('station_name')).toBe('EDXY_TWR');
  });

  it('meldet HTTP 503 als nicht erreichbar', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'Roster service temporarily unavailable' }, 503));
    const result = await getRosterStatus(1234567);
    expect(result.status).toBe('unavailable');
  });

  it('meldet Netzwerkfehler und unerwartete Antworten als nicht erreichbar', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect((await getRosterStatus(1)).status).toBe('unavailable');

    fetchMock.mockResolvedValueOnce(jsonResponse({ on_roster: 'ja' }));
    expect((await getRosterStatus(2)).status).toBe('unavailable');

    fetchMock.mockResolvedValueOnce(jsonResponse({ stations: [{ station: 'EDDF_TWR' }] }));
    expect((await getCourseStatus(3)).status).toBe('unavailable');
  });

  it('verrät den Token nicht in der Fehlermeldung', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 401));
    const result = await getRosterStatus(1234567);
    expect(JSON.stringify(result)).not.toContain('geheim');
  });

  it('cached Antworten und legt gleichzeitige Anfragen zusammen', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ user_id: 1, on_roster: true, on_s1_theory_roster: true })
    );

    const [a, b] = await Promise.all([getRosterStatus(1), getRosterStatus(1)]);
    const c = await getRosterStatus(1);

    expect(a).toEqual(b);
    expect(c).toEqual(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fragt nach einem Fehler erst nach kurzer Pause erneut', async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockResolvedValueOnce(jsonResponse({}, 503));
      expect((await getRosterStatus(1)).status).toBe('unavailable');
      expect((await getRosterStatus(1)).status).toBe('unavailable');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(61_000);
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ user_id: 1, on_roster: false, on_s1_theory_roster: false })
      );
      expect(await getRosterStatus(1)).toEqual({
        status: 'ok',
        value: { onRoster: false, onS1TheoryRoster: false },
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
