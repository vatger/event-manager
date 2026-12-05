import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock, getMock } = vi.hoisted(() => {
  const op = (name: string) => vi.fn((args?: unknown) => ({ op: name, args }));
  return {
    getMock: vi.fn(),
    prismaMock: {
      $transaction: vi.fn(async (ops: unknown[]) => ops),
      trainingSoloCache: { deleteMany: op('solo.delete'), createMany: op('solo.create') },
      trainingEndorsementCache: { deleteMany: op('endo.delete'), createMany: op('endo.create') },
      trainingFamiliarizationCache: { deleteMany: op('fam.delete'), createMany: op('fam.create') },
      trainingCacheMetadata: { upsert: op('meta.upsert'), findFirst: vi.fn() },
    },
  };
});

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock, default: prismaMock }));
vi.mock('../../cache/cacheManager', () => ({ invalidateAllCaches: vi.fn() }));
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return { ...actual, default: { ...actual.default, get: getMock, isAxiosError: actual.isAxiosError } };
});

import { fetchTrainingList, refreshTrainingCache, TrainingCacheRefreshError } from '../cacheService';

function httpError(status: number) {
  return new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_RESPONSE', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: null,
  });
}

function writtenOps(): string[] {
  return (prismaMock.$transaction.mock.calls[0][0] as { op: string }[]).map((o) => o.op);
}

const ok = (data: unknown[]) => ({ data: { data } });

const SOLO = { id: 1, userCid: 111, position: 'EDDM_TWR', mentor: 2, positionDays: 30, expireAt: '2026-12-31T00:00:00Z', createdAt: '2026-12-01T00:00:00Z' };
const ENDO = { id: 1, userCid: 111, position: 'EDDM_APP', createdAt: '2026-12-01T00:00:00Z' };
const FAM = { vatsim_id: '111', sector: 'ALB', fir: 'EDMM' };

function routeByUrl(handlers: Record<string, () => unknown>) {
  getMock.mockImplementation(async (url: string) => {
    const result = handlers[url]();
    if (result instanceof Error) throw result;
    return result;
  });
}

describe('fetchTrainingList', () => {
  beforeEach(() => {
    getMock.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('wiederholt nach 504 und liefert dann die Daten', async () => {
    getMock.mockRejectedValueOnce(httpError(504)).mockResolvedValueOnce(ok([FAM]));
    expect(await fetchTrainingList('u', {}, [0, 0])).toEqual([FAM]);
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('wiederholt auch bei Netzwerkfehlern', async () => {
    getMock
      .mockRejectedValueOnce(new AxiosError('timeout', 'ECONNABORTED'))
      .mockResolvedValueOnce(ok([]));
    expect(await fetchTrainingList('u', {}, [0, 0])).toEqual([]);
  });

  it('gibt nach drei Versuchen mit klarer Meldung auf', async () => {
    getMock.mockRejectedValue(httpError(504));
    await expect(fetchTrainingList('u', {}, [0, 0])).rejects.toThrow('HTTP 504 nach 3 Versuchen');
    expect(getMock).toHaveBeenCalledTimes(3);
  });

  it('wiederholt 401 nicht', async () => {
    getMock.mockRejectedValue(httpError(401));
    await expect(fetchTrainingList('u', {}, [0, 0])).rejects.toThrow('HTTP 401');
    expect(getMock).toHaveBeenCalledTimes(1);
  });
});

describe('refreshTrainingCache', () => {
  beforeEach(() => {
    getMock.mockReset();
    prismaMock.$transaction.mockClear();
    vi.stubEnv('TRAINING_API_TOKEN', 't');
    vi.stubEnv('TRAINING_API_SOLOS_URL', 'solos');
    vi.stubEnv('TRAINING_API_ENDORSEMENTS_URL', 'endo');
    vi.stubEnv('TRAINING_API_FAMILIARIZATIONS_URL', 'fams');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('ersetzt alle drei Quellen und setzt lastUpdated, wenn alles klappt', async () => {
    routeByUrl({ solos: () => ok([SOLO]), endo: () => ok([ENDO]), fams: () => ok([FAM]) });

    expect(await refreshTrainingCache({ retryDelaysMs: [0, 0] })).toEqual({
      solos: 1,
      endorsements: 1,
      familiarizations: 1,
    });
    const ops = writtenOps();
    expect(ops).toEqual([
      'solo.delete', 'solo.create', 'endo.delete', 'endo.create', 'fam.delete', 'fam.create', 'meta.upsert',
    ]);
  });

  it('aktualisiert bei hängenden Familiarisierungen trotzdem Solos und Endorsements', async () => {
    routeByUrl({ solos: () => ok([SOLO]), endo: () => ok([ENDO]), fams: () => httpError(504) });

    const err = await refreshTrainingCache({ retryDelaysMs: [0, 0] }).catch((e) => e);

    expect(err).toBeInstanceOf(TrainingCacheRefreshError);
    expect(err.message).toContain('Familiarisierungen: HTTP 504 nach 3 Versuchen');
    expect(err.message).toContain('Aktualisiert: Solos, Endorsements');
    const ops = writtenOps();
    expect(ops).toEqual(['solo.delete', 'solo.create', 'endo.delete', 'endo.create']);
  });

  it('schreibt nichts, wenn alle Quellen ausfallen', async () => {
    routeByUrl({ solos: () => httpError(503), endo: () => httpError(503), fams: () => httpError(503) });

    await expect(refreshTrainingCache({ retryDelaysMs: [0, 0] })).rejects.toThrow('Der alte Stand bleibt erhalten');
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});
