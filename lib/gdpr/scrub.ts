/**
 * Anonymisieren für die DSGVO-Löschung.
 *
 * Manches, was eine Person hinterlassen hat, gehört nicht ihr allein:
 * Protokollzeilen eines Events, Zwischenstände eines Besetzungsplans,
 * Benachrichtigungen an das Eventteam. Diese Einträge bleiben, nur die
 * Person verschwindet daraus – Name und CID werden ersetzt, Schichten der
 * Person aus gespeicherten Plänen entfernt.
 */

export const DELETED_USER_LABEL = "Gelöschter Nutzer";

export interface ScrubTarget {
  cid: number;
  /** Name, wie er im Eventmanager gespeichert war (null, wenn unbekannt) */
  name: string | null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Namen erst ab drei Zeichen ersetzen – kürzere träfen beliebige Wörter. */
function usableName(name: string | null): string | null {
  const trimmed = name?.trim();
  return trimmed && trimmed.length >= 3 ? trimmed : null;
}

/**
 * Ersetzt Name und CID der Person in einem Text, z. B.
 * „Max Muster (CID: 1234567) hat sich angemeldet“ → „Gelöschter Nutzer hat sich angemeldet“.
 */
export function scrubText(text: string, target: ScrubTarget): string {
  const cid = String(target.cid);
  const name = usableName(target.name);
  // Wortgrenzen auch für Umlaute: kein Buchstabe/keine Ziffer davor oder danach
  const before = "(?<![\\p{L}\\p{N}])";
  const after = "(?![\\p{L}\\p{N}])";
  let out = text;

  if (name) {
    // „Name (CID: 123)“ / „Name (123)“ in einem Rutsch
    out = out.replace(
      new RegExp(`${before}${escapeRegExp(name)}\\s*\\(\\s*(?:CID:?\\s*)?${cid}\\s*\\)`, "gu"),
      DELETED_USER_LABEL
    );
  }
  out = out.replace(new RegExp(`${before}CID:?\\s*${cid}${after}`, "giu"), DELETED_USER_LABEL);
  if (name) {
    out = out.replace(new RegExp(`${before}${escapeRegExp(name)}${after}`, "gu"), DELETED_USER_LABEL);
  }
  out = out.replace(new RegExp(`${before}${cid}${after}`, "gu"), DELETED_USER_LABEL);
  // „Gelöschter Nutzer (Gelöschter Nutzer)“ zusammenziehen
  const label = escapeRegExp(DELETED_USER_LABEL);
  out = out.replace(new RegExp(`${label}\\s*\\(${label}\\)`, "g"), DELETED_USER_LABEL);
  return out;
}

/** Enthält der Text Name oder CID der Person? */
export function mentions(text: string | null | undefined, target: ScrubTarget): boolean {
  return !!text && scrubText(text, target) !== text;
}

/**
 * Anonymisiert beliebiges JSON: Zahlen gleich der CID werden null, Texte
 * werden wie in scrubText bereinigt.
 */
export function scrubJson(value: unknown, target: ScrubTarget): unknown {
  if (typeof value === "number") return value === target.cid ? null : value;
  if (typeof value === "string") return scrubText(value, target);
  if (Array.isArray(value)) return value.map((v) => scrubJson(v, target));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, scrubJson(v, target)])
    );
  }
  return value;
}

/**
 * Gespeicherter Plan (Zwischenstand oder veröffentlichte Fassung): Schichten
 * der Person fallen weg, der Rest wird anonymisiert.
 */
export function scrubRosterData(data: unknown, target: ScrubTarget): unknown {
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.assignments)) {
      const assignments = obj.assignments.filter(
        (a) => !(a && typeof a === "object" && (a as { userCID?: unknown }).userCID === target.cid)
      );
      return scrubJson({ ...obj, assignments }, target);
    }
  }
  return scrubJson(data, target);
}

/** Hat sich durch das Anonymisieren etwas geändert? */
export function jsonChanged(before: unknown, after: unknown): boolean {
  return JSON.stringify(before) !== JSON.stringify(after);
}
