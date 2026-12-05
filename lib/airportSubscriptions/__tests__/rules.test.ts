import { describe, expect, it } from "vitest";
import { deadlineReminderDue, normalizeIcaoList, pickRecipients } from "../rules";

const h = (n: number) => n * 3600_000;

describe("normalizeIcaoList", () => {
  it("vereinheitlicht, filtert Ungültiges und entfernt Doppelte", () => {
    expect(normalizeIcaoList([" eddm", "EDDM", "EDDF", "XX", 5, "EDD1"])).toEqual(["EDDF", "EDDM"]);
    expect(normalizeIcaoList("EDDM")).toEqual([]);
  });
});

describe("pickRecipients", () => {
  const subs = [
    { userCID: 1, icao: "EDDM" },
    { userCID: 1, icao: "EDMO" },
    { userCID: 2, icao: "EDDF" },
    { userCID: 3, icao: "eddm" },
    { userCID: 4, icao: "EDDM" },
  ];

  it("eine Nachricht pro Nutzer mit allen passenden Flughäfen", () => {
    const r = pickRecipients(["EDMO", "EDDM"], subs, []);
    expect(r.get(1)).toEqual(["EDDM", "EDMO"]);
    expect(r.has(2)).toBe(false);
    expect(r.get(3)).toEqual(["EDDM"]);
  });

  it("lässt Angemeldete und Abgemeldete aus", () => {
    const r = pickRecipients(["EDDM"], subs, [1, 4]);
    expect([...r.keys()]).toEqual([3]);
  });
});

describe("deadlineReminderDue", () => {
  const now = new Date("2026-12-10T12:00:00Z");

  it("wartet, solange der Anmeldeschluss weiter als 48h weg ist", () => {
    const e = { signupDeadline: new Date(now.getTime() + h(72)), subscribersSignupNotifiedAt: new Date(now.getTime() - h(100)) };
    expect(deadlineReminderDue(e, now)).toBe("wait");
  });

  it("verschickt im 48h-Fenster", () => {
    const e = { signupDeadline: new Date(now.getTime() + h(30)), subscribersSignupNotifiedAt: new Date(now.getTime() - h(100)) };
    expect(deadlineReminderDue(e, now)).toBe("send");
  });

  it("überspringt, wenn die Anmeldestart-Nachricht erst kurz her ist", () => {
    const e = { signupDeadline: new Date(now.getTime() + h(30)), subscribersSignupNotifiedAt: new Date(now.getTime() - h(2)) };
    expect(deadlineReminderDue(e, now)).toBe("skip");
  });

  it("überspringt ohne oder nach Anmeldeschluss", () => {
    expect(deadlineReminderDue({ signupDeadline: null, subscribersSignupNotifiedAt: null }, now)).toBe("skip");
    expect(deadlineReminderDue({ signupDeadline: new Date(now.getTime() - h(1)), subscribersSignupNotifiedAt: null }, now)).toBe("skip");
  });
});
