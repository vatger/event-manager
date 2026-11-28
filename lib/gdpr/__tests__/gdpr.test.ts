import { describe, expect, it } from "vitest";
import {
  DELETED_USER_LABEL as L,
  jsonChanged,
  mentions,
  scrubJson,
  scrubRosterData,
  scrubText,
} from "../scrub";

const target = { cid: 1234567, name: "Jörg Müller" };

describe("scrubText", () => {
  it("ersetzt Name mit CID in Klammern als Ganzes", () => {
    expect(scrubText("Jörg Müller (CID: 1234567) hat sich angemeldet", target)).toBe(
      `${L} hat sich angemeldet`
    );
    expect(scrubText("Jörg Müller (1234567) eingeteilt", target)).toBe(`${L} eingeteilt`);
  });

  it("ersetzt Name und CID auch einzeln", () => {
    expect(scrubText("Anmeldung von Jörg Müller geändert", target)).toBe(`Anmeldung von ${L} geändert`);
    expect(scrubText("Anmeldung von CID 1234567 gelöscht", target)).toBe(`Anmeldung von ${L} gelöscht`);
    expect(scrubText("Nutzer 1234567 entfernt", target)).toBe(`Nutzer ${L} entfernt`);
  });

  it("lässt andere Namen und Zahlen stehen", () => {
    expect(scrubText("Jörg Müllers Station", target)).toBe("Jörg Müllers Station");
    expect(scrubText("CID 12345678 und 123456", target)).toBe("CID 12345678 und 123456");
    expect(scrubText("Station EDDM_TWR", target)).toBe("Station EDDM_TWR");
  });

  it("ersetzt sehr kurze Namen nicht", () => {
    expect(scrubText("Al hat Al geschrieben", { cid: 1, name: "Al" })).toBe("Al hat Al geschrieben");
  });

  it("erkennt Erwähnungen", () => {
    expect(mentions("Jörg Müller angemeldet", target)).toBe(true);
    expect(mentions("Anna angemeldet", target)).toBe(false);
    expect(mentions(null, target)).toBe(false);
  });
});

describe("scrubJson", () => {
  it("nullt die CID und bereinigt Texte, auch verschachtelt", () => {
    const input = { targetCID: 1234567, other: 7654321, note: ["Jörg Müller", { changedBy: 1234567 }] };
    expect(scrubJson(input, target)).toEqual({
      targetCID: null,
      other: 7654321,
      note: [L, { changedBy: null }],
    });
  });

  it("lässt Werte ohne Bezug unverändert", () => {
    const input = { a: 1, b: "x", c: null, d: true };
    expect(jsonChanged(input, scrubJson(input, target))).toBe(false);
  });
});

describe("scrubRosterData", () => {
  it("entfernt Schichten der Person aus gespeicherten Plänen", () => {
    const data = {
      slotMinutes: 30,
      stations: [{ callsign: "EDDM_TWR" }],
      assignments: [
        { stationCallsign: "EDDM_TWR", type: "controller", userCID: 1234567 },
        { stationCallsign: "EDDM_TWR", type: "controller", userCID: 1111111 },
        { stationCallsign: null, type: "personal", userCID: 1234567, label: "Mentor" },
        { stationCallsign: "EDDM_GND", type: "custom", userCID: null, label: "Training Jörg Müller" },
      ],
    };
    expect(scrubRosterData(data, target)).toEqual({
      slotMinutes: 30,
      stations: [{ callsign: "EDDM_TWR" }],
      assignments: [
        { stationCallsign: "EDDM_TWR", type: "controller", userCID: 1111111 },
        { stationCallsign: "EDDM_GND", type: "custom", userCID: null, label: `Training ${L}` },
      ],
    });
  });
});

describe("checkGdprAuth", () => {
  it("nimmt nur das hinterlegte Token an", async () => {
    const { checkGdprAuth } = await import("../gdprAuth");
    expect(checkGdprAuth("Token geheim123", "geheim123")).toBe("ok");
    expect(checkGdprAuth("token geheim123", "geheim123")).toBe("ok");
    expect(checkGdprAuth("Bearer geheim123", "geheim123")).toBe("ok");
    expect(checkGdprAuth("Token falsch", "geheim123")).toBe("denied");
    expect(checkGdprAuth("geheim123", "geheim123")).toBe("denied");
    expect(checkGdprAuth(null, "geheim123")).toBe("denied");
  });

  it("bleibt ohne hinterlegtes Token zu", async () => {
    const { checkGdprAuth } = await import("../gdprAuth");
    expect(checkGdprAuth("Token undefined", undefined)).toBe("unconfigured");
    expect(checkGdprAuth("Token ", "")).toBe("unconfigured");
    expect(checkGdprAuth("Bearer undefined", "  ")).toBe("unconfigured");
  });

  it("prüft die CID", async () => {
    const { parseCid } = await import("../gdprAuth");
    expect(parseCid("1234567")).toBe(1234567);
    expect(parseCid("0")).toBeNull();
    expect(parseCid("-5")).toBeNull();
    expect(parseCid("12abc")).toBeNull();
    expect(parseCid("1e5")).toBeNull();
  });
});
