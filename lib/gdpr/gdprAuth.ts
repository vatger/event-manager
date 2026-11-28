import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Zugang zu den DSGVO-Endpunkten (/api/gdpr-removal/{cid}).
 *
 * Aufgerufen werden sie von der VATGER-Homepage mit dem Header
 * `Authorization: Token <Token>`; das Token legt der Eventmanager in der
 * Umgebungsvariable ADMIN_API_TOKEN fest. `Bearer <Token>` wird ebenfalls
 * angenommen, damit bestehende Aufrufe weiter funktionieren.
 *
 * Ist kein Token hinterlegt, bleiben die Endpunkte zu – ein leerer Wert darf
 * nie als gültiges Token gelten.
 */

export type GdprAuthResult = "ok" | "unconfigured" | "denied";

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function checkGdprAuth(
  authorization: string | null,
  expected: string | undefined = process.env.ADMIN_API_TOKEN
): GdprAuthResult {
  const secret = expected?.trim();
  if (!secret) return "unconfigured";
  const match = /^(?:Token|Bearer)\s+(\S+)$/i.exec(authorization?.trim() ?? "");
  if (!match) return "denied";
  // Hashes gleicher Länge vergleichen: Laufzeit verrät weder Inhalt noch Länge
  return timingSafeEqual(digest(match[1]), digest(secret)) ? "ok" : "denied";
}

/** CID aus der URL: nur positive ganze Zahlen */
export function parseCid(raw: string): number | null {
  if (!/^\d{1,10}$/.test(raw)) return null;
  const cid = Number(raw);
  return cid > 0 && Number.isSafeInteger(cid) ? cid : null;
}
