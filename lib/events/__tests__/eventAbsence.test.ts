import { describe, expect, it } from "vitest";
import { canReportAbsence } from "../eventAbsence";

const now = new Date("2026-12-06T12:00:00Z");
const future = "2027-01-10T18:00:00Z";

describe("canReportAbsence", () => {
  it("erlaubt N/A schon in der Planung, also vor Anmeldestart", () => {
    expect(canReportAbsence({ status: "PLANNING", endTime: future }, now)).toBe(true);
  });

  it("erlaubt N/A während und nach der Anmeldephase", () => {
    expect(canReportAbsence({ status: "SIGNUP_OPEN", endTime: future }, now)).toBe(true);
    expect(canReportAbsence({ status: "SIGNUP_CLOSED", endTime: future }, now)).toBe(true);
  });

  it("sperrt Entwürfe, abgesagte Events und veröffentlichte Pläne", () => {
    for (const status of ["DRAFT", "CANCELLED", "ROSTER_PUBLISHED"]) {
      expect(canReportAbsence({ status, endTime: future }, now)).toBe(false);
    }
  });

  it("sperrt vergangene Events", () => {
    expect(canReportAbsence({ status: "PLANNING", endTime: "2026-12-01T18:00:00Z" }, now)).toBe(false);
  });
});
