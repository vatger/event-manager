/** Ordered level hierarchy: DEL < GND < TWR < APP < CTR */
export type AirportLevel = 'DEL' | 'GND' | 'TWR' | 'APP' | 'CTR';

export const LEVEL_ORDER: AirportLevel[] = ['DEL', 'GND', 'TWR', 'APP', 'CTR'];

export function levelRank(level: AirportLevel): number {
  return LEVEL_ORDER.indexOf(level);
}

/** Airport-specific policy derived from datahub station data */
export interface AirportPolicy {
  airport: string;
  fir?: string;
  isTier1: boolean;
  /** From which level a T1 endorsement is required (tier1 airports: TWR) */
  tier1RequiredFrom?: AirportLevel;
  /** Whether an AFIS/T2 endorsement is required (gcapStatus === 'AFIS') */
  requiresAfis: boolean;
  /** Whether the TWR station can be staffed with S1 (GND level) rating */
  s1TwrAllowed: boolean;
  /** Maximum level allowed for S1-theory-only controllers (if applicable) */
  s1TheoryMaxLevel?: AirportLevel;
  /**
   * Callsign der AFIS-Station (z. B. "EDXY_TWR"), wenn requiresAfis gesetzt ist.
   * Gegen diese Station prüft der Login-Monitor das AFIS-Endorsement.
   */
  afisStation?: string;
  /** Ebene der AFIS-Station (TWR oder GND); bis zu dieser Ebene gilt die AFIS-Pflicht */
  afisLevel?: AirportLevel;
  /** Required course IDs per level (keyed by AirportLevel) */
  requiredCourses?: Partial<Record<AirportLevel, string[]>>;
}

/** Input to an individual rule for a given level */
export interface RuleInput {
  level: AirportLevel;
  user: {
    userCID: number;
    rating: number;
  };
  policy: AirportPolicy;
  data: EligibilityData;
}

/** Result of evaluating a single rule for a given level */
export interface RuleResult {
  /** Whether this rule allows the level */
  allowed: boolean;
  /** Short human-readable reason added to restrictions if the level is granted */
  restriction?: string;
  /** Short reason explaining why the level is blocked (for debug/reasonsPerLevel) */
  blockReason?: string;
}

/**
 * Herkunft eines Datums aus dem Login-Monitor.
 *  - live:        echte Antwort des Login-Monitors
 *  - disabled:    Login-Monitor nicht konfiguriert → großzügiger Standard
 *  - unavailable: Login-Monitor nicht erreichbar → großzügiger Standard
 *  - notRequired: für diesen Flughafen nicht nötig (nur AFIS)
 */
export type DataSourceStatus = 'live' | 'disabled' | 'unavailable' | 'notRequired';

/**
 * AFIS-Endorsement laut Login-Monitor.
 *  - granted / missing: sicher bekannt
 *  - unknown: nicht prüfbar (Login-Monitor aus, oder seine Prüfung scheitert vorher
 *    an etwas anderem, z. B. einem fehlenden Kurs)
 *  - notRequired: Flughafen ist kein AFIS-Platz
 */
export type AfisEndorsementStatus = 'granted' | 'missing' | 'unknown' | 'notRequired';

/** All training + login-monitor data needed by the engine */
export interface EligibilityData {
  /** T1 endorsements (e.g. "EDDM_TWR", "EDDM_APP") – for this airport/FIR */
  endorsements: string[];
  /** All T1 endorsements (unfiltered, for "no APP" checks) */
  allEndorsements: string[];
  /** Solo positions with expiry (e.g. {position: "EDDM_TWR", expiry: Date}) */
  solos: { position: string; expiry: Date }[];
  /** Solo positions filtered to this airport/FIR */
  relevantSoloPositions: string[];
  /** Familiarization sectors for the relevant FIR */
  famsForFir: string[];
  /** Whether the user is on the active roster (Login-Monitor; true if unknown) */
  isOnRoster: boolean;
  /**
   * Whether the user is on the S1-theory-only roster (Login-Monitor; false if unknown).
   * Wie im Login-Monitor greift das nur zusammen mit S1-Rating (siehe s1TheoryRule).
   */
  isS1TheoryOnly: boolean;
  /** AFIS/T2 endorsement status for this airport (Login-Monitor) */
  afisEndorsement: AfisEndorsementStatus;
  /** Names of missing required Moodle courses per level (Login-Monitor) */
  missingCourses: Partial<Record<AirportLevel, string[]>>;
  /** Woher Roster, Kurse und AFIS stammen – für Debug-Ansicht und Logs */
  sources: {
    roster: DataSourceStatus;
    courses: DataSourceStatus;
    afis: DataSourceStatus;
  };
}

/** Per-level evaluation detail (for debug / Roster Editor) */
export interface LevelEvaluation {
  level: AirportLevel;
  allowed: boolean;
  /** Restrictions that apply if this level is chosen */
  restrictions: string[];
  /** Reasons why this level is blocked (non-empty only when allowed === false) */
  blockReasons: string[];
}

/** Result produced by EligibilityEngine.evaluate() */
export interface EligibilityResult {
  /** The highest level the user may be assigned to, or null if none */
  maxAllowedGroup: 'GND' | 'TWR' | 'APP' | 'CTR' | null;
  /**
   * Every level the user may actually staff – not a range.
   *
   * The hierarchy DEL < GND < TWR < APP < CTR does NOT imply that a higher
   * level covers the lower ones: a controller may hold APP without the
   * airport's TWR endorsement, or CTR through a FIR endorsement without any
   * airport rating at all. Consumers must check membership in this list
   * instead of comparing ranks against maxAllowedGroup.
   */
  allowedLevels: AirportLevel[];
  /** Restrictions that apply to the maxAllowedGroup (displayed in UI) */
  restrictions: string[];
  /** Per-level breakdown for debugging / Roster Editor */
  reasonsPerLevel: LevelEvaluation[];
}
