import { describe, expect, it } from 'vitest';
import { EligibilityEngine } from '../engine';
import { interpretAfisCheck } from '../afisService';
import { AirportPolicy, EligibilityData } from '../types';

function policy(overrides: Partial<AirportPolicy> = {}): AirportPolicy {
  return {
    airport: 'EDXY',
    fir: 'EDGG',
    isTier1: false,
    requiresAfis: false,
    s1TwrAllowed: false,
    ...overrides,
  };
}

function data(overrides: Partial<EligibilityData> = {}): EligibilityData {
  return {
    endorsements: [],
    allEndorsements: [],
    solos: [],
    relevantSoloPositions: [],
    famsForFir: ['A', 'B', 'C'],
    isOnRoster: true,
    isS1TheoryOnly: false,
    afisEndorsement: 'notRequired',
    missingCourses: {},
    sources: { roster: 'live', courses: 'live', afis: 'notRequired' },
    ...overrides,
  };
}

const S1 = 2;
const S2 = 3;
const C1 = 5;

describe('Roster aus dem Login-Monitor', () => {
  it('sperrt alle Ebenen, wenn der Controller nicht im Roster ist', () => {
    const result = EligibilityEngine.evaluate(
      { userCID: 1, rating: C1 },
      policy(),
      data({ isOnRoster: false })
    );
    expect(result.maxAllowedGroup).toBeNull();
    expect(result.allowedLevels).toEqual([]);
    expect(result.reasonsPerLevel[0].blockReasons).toEqual(['nicht im Roster']);
  });
});

describe('S1-Theory-Roster', () => {
  it('beschränkt S1 auf die s1_theory-Ebenen des Flughafens', () => {
    const result = EligibilityEngine.evaluate(
      { userCID: 1, rating: S1 },
      policy({ s1TheoryMaxLevel: 'DEL' }),
      data({ isS1TheoryOnly: true })
    );
    expect(result.allowedLevels).toEqual(['DEL']);
    expect(result.reasonsPerLevel.find((l) => l.level === 'GND')?.blockReasons).toEqual([
      'S1 Theory only – max. DEL',
    ]);
  });

  it('sperrt Flughäfen ohne s1_theory-Station', () => {
    const result = EligibilityEngine.evaluate(
      { userCID: 1, rating: S1 },
      policy(),
      data({ isS1TheoryOnly: true })
    );
    expect(result.allowedLevels).toEqual([]);
  });

  it('greift wie im Login-Monitor nur zusammen mit S1-Rating', () => {
    const result = EligibilityEngine.evaluate(
      { userCID: 1, rating: S2 },
      policy(),
      data({ isS1TheoryOnly: true })
    );
    expect(result.maxAllowedGroup).toBe('TWR');
  });
});

describe('Moodle-Kurse', () => {
  it('lässt die Ebene zu, meldet den offenen Kurs aber als Restriction', () => {
    const result = EligibilityEngine.evaluate(
      { userCID: 1, rating: S2 },
      policy(),
      data({ missingCourses: { TWR: ['EDXY Tower Kurs'] } })
    );
    expect(result.maxAllowedGroup).toBe('TWR');
    expect(result.restrictions).toContain('Moodle-Kurs offen: EDXY Tower Kurs');
  });
});

describe('AFIS-Endorsement', () => {
  const afisPolicy = policy({ requiresAfis: true, afisStation: 'EDXY_TWR', afisLevel: 'TWR' });

  it('sperrt die AFIS-Station und alles darunter, wenn das Endorsement fehlt', () => {
    const result = EligibilityEngine.evaluate(
      { userCID: 1, rating: C1 },
      afisPolicy,
      data({ afisEndorsement: 'missing' })
    );
    expect(result.allowedLevels).toEqual(['APP', 'CTR']);
    expect(result.reasonsPerLevel.find((l) => l.level === 'TWR')?.blockReasons).toEqual([
      'AFIS Endorsement fehlt',
    ]);
  });

  it('lässt mit Endorsement ohne Restriction zu', () => {
    const result = EligibilityEngine.evaluate(
      { userCID: 1, rating: S2 },
      afisPolicy,
      data({ afisEndorsement: 'granted' })
    );
    expect(result.maxAllowedGroup).toBe('TWR');
    expect(result.restrictions).not.toContain('AFIS Endorsement (nicht verifiziert)');
  });

  it('markiert einen unbekannten Status als nicht verifiziert, statt zu sperren', () => {
    const result = EligibilityEngine.evaluate(
      { userCID: 1, rating: S2 },
      afisPolicy,
      data({ afisEndorsement: 'unknown' })
    );
    expect(result.maxAllowedGroup).toBe('TWR');
    expect(result.restrictions).toContain('AFIS Endorsement (nicht verifiziert)');
  });
});

describe('interpretAfisCheck', () => {
  const check = (mayControl: boolean, reason: string) =>
    interpretAfisCheck({
      status: 'ok',
      value: { mayControl, reason, requiredCourses: [], solo: null },
    });

  it('erkennt ein vorhandenes Endorsement', () => {
    expect(check(true, 'You may control EDXY_TWR.')).toEqual({
      afisEndorsement: 'granted',
      source: 'live',
    });
  });

  it('erkennt ein fehlendes Endorsement an der Begründung', () => {
    expect(check(false, 'You need an AFIS endorsement to control EDXY_TWR.')).toEqual({
      afisEndorsement: 'missing',
      source: 'live',
    });
  });

  it('bleibt unbekannt, wenn die Prüfung vorher an etwas anderem scheitert', () => {
    expect(
      check(false, 'Before you control EDXY_TWR, you need to pass the following courses:')
    ).toEqual({ afisEndorsement: 'unknown', source: 'live' });
  });

  it('bleibt unbekannt, wenn der Login-Monitor fehlt', () => {
    expect(interpretAfisCheck({ status: 'disabled' })).toEqual({
      afisEndorsement: 'unknown',
      source: 'disabled',
    });
  });
});
