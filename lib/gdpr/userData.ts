import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidateAllCaches } from "@/lib/cache/cacheManager";
import { jsonChanged, mentions, scrubJson, scrubRosterData, scrubText, type ScrubTarget } from "./scrub";

/**
 * DSGVO: Auskunft über alle Daten einer Person und deren Löschung.
 *
 * Eine Person ist im Eventmanager mehr als ihr Nutzer-Datensatz: Anmeldungen,
 * Rollen, Notizen des Eventteams, Einträge in Protokollen und gespeicherten
 * Plänen hängen über die CID an ihr, oft ohne Fremdschlüssel. Diese Datei
 * kennt alle diese Stellen – kommt ein neues Modell mit CID hinzu, gehört es
 * hier in Auskunft und Löschung.
 */

const eventRef = { select: { id: true, name: true, startTime: true, endTime: true } } as const;

/** Alle Daten zu einer CID – null, wenn es keine gibt. */
export async function exportUserData(cid: number) {
  const user = await prisma.user.findUnique({
    where: { cid },
    select: {
      id: true,
      cid: true,
      name: true,
      rating: true,
      createdAt: true,
      updatedAt: true,
      emailNotificationsEnabled: true,
      fir: { select: { code: true, name: true } },
    },
  });

  const [
    eventSignups,
    eventAbsences,
    weeklySignups,
    weeklyRosterAssignments,
    rosterAssignments,
    rosterNotesAboutUser,
    rosterEditorRoles,
    eventResponsibilities,
    groupMemberships,
    vatgerLeitung,
    weeklyManagerRoles,
    cptResponsibilities,
    assignedTasks,
    notifications,
    commentsAboutUser,
    commentsWritten,
    endorsements,
    soloEndorsements,
    familiarizations,
    eventActivity,
    rosterActivity,
    apiTokensCreated,
    blockedDatesCreated,
    eventsCreated,
    airportSubscriptions,
  ] = await Promise.all([
    prisma.eventSignup.findMany({
      where: { userCID: cid },
      select: {
        event: eventRef,
        availability: true,
        breakrequests: true,
        preferredStations: true,
        remarks: true,
        excludedAirports: true,
        signedUpAfterDeadline: true,
        modifiedAfterDeadline: true,
        changeLog: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.eventAbsence.findMany({
      where: { userCID: cid },
      select: { event: eventRef, reason: true, createdAt: true, updatedAt: true },
    }),
    prisma.weeklyEventSignup.findMany({
      where: { userCID: cid },
      select: {
        occurrence: { select: { date: true, config: { select: { name: true } } } },
        remarks: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.weeklyEventRoster.findMany({
      where: { userCID: cid },
      select: {
        occurrence: { select: { date: true, config: { select: { name: true } } } },
        station: true,
        assignmentType: true,
        createdAt: true,
      },
    }),
    prisma.eventRosterAssignment.findMany({
      where: { userCID: cid },
      select: {
        roster: { select: { event: eventRef } },
        station: { select: { callsign: true } },
        type: true,
        label: true,
        startTime: true,
        endTime: true,
      },
    }),
    // Interne Planungsnotizen des Eventteams zu der Person (ohne Verfasser)
    prisma.eventRosterNote.findMany({
      where: { userCID: cid },
      select: { roster: { select: { event: eventRef } }, note: true, flag: true, createdAt: true, updatedAt: true },
    }),
    prisma.eventRosterEditor.findMany({
      where: { userCID: cid },
      select: { roster: { select: { event: eventRef } }, createdAt: true },
    }),
    prisma.eventResponsible.findMany({
      where: { userCID: cid },
      select: { event: eventRef, createdAt: true },
    }),
    prisma.userGroup.findMany({
      where: { userCID: cid },
      select: { group: { select: { name: true, kind: true, fir: { select: { code: true } } } } },
    }),
    prisma.vATGERLeitung.findUnique({ where: { userCID: cid }, select: { createdAt: true } }),
    prisma.weeklyEventManager.findMany({
      where: { userCID: cid },
      select: { config: { select: { name: true } }, createdAt: true },
    }),
    prisma.cptResponsible.findMany({
      where: { userCID: cid },
      select: { firCode: true, createdAt: true },
    }),
    prisma.eventTask.findMany({
      where: { assigneeCID: cid },
      select: { event: eventRef, title: true, status: true, dueDate: true, createdAt: true },
    }),
    prisma.notification.findMany({
      where: { userCID: cid },
      select: { type: true, title: true, message: true, event: eventRef, readAt: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    // Notizen des Eventteams zu der Person (ohne Verfasser)
    prisma.userComment.findMany({
      where: { userCID: cid },
      select: { comment: true, createdAt: true, updatedAt: true },
    }),
    prisma.userComment.findMany({
      // Nur dass und wann – Inhalt und Bezugsperson betreffen jemand anderen
      where: { authorCID: cid },
      select: { createdAt: true, updatedAt: true },
    }),
    prisma.trainingEndorsementCache.findMany({
      where: { userCID: cid },
      select: { position: true, createdAt: true, fetchedAt: true },
    }),
    prisma.trainingSoloCache.findMany({
      where: { userCID: cid },
      select: { position: true, expiry: true, createdAt: true, fetchedAt: true },
    }),
    prisma.trainingFamiliarizationCache.findMany({
      where: { userCID: cid },
      select: { sectorFir: true, sectorName: true, fetchedAt: true },
    }),
    prisma.eventActivity.findMany({
      where: { actorCID: cid },
      select: { event: eventRef, category: true, action: true, summary: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.eventRosterActivity.findMany({
      where: { OR: [{ actorCID: cid }, { targetCID: cid }] },
      select: {
        roster: { select: { event: eventRef } },
        action: true,
        summary: true,
        actorCID: true,
        targetCID: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.apiToken.findMany({
      where: { createdByCID: cid },
      select: { name: true, tokenPrefix: true, firCode: true, createdAt: true, revokedAt: true },
    }),
    user
      ? prisma.calendarBlockedDate.findMany({
          where: { createdById: user.id },
          select: { startDate: true, endDate: true, reason: true, createdAt: true },
        })
      : Promise.resolve([]),
    user
      ? prisma.event.findMany({ where: { createdById: user.id }, select: { id: true, name: true, startTime: true } })
      : Promise.resolve([]),
    prisma.airportSubscription.findMany({ where: { userCID: cid }, select: { icao: true, createdAt: true } }),
  ]);

  const collections = {
    eventSignups,
    eventAbsences,
    weeklySignups,
    weeklyRosterAssignments,
    rosterAssignments: rosterAssignments.map(({ roster, station, ...a }) => ({
      event: roster.event,
      station: station?.callsign ?? null,
      ...a,
    })),
    rosterNotesAboutUser: rosterNotesAboutUser.map(({ roster, ...n }) => ({ event: roster.event, ...n })),
    rosterEditorRoles: rosterEditorRoles.map(({ roster, ...r }) => ({ event: roster.event, ...r })),
    eventResponsibilities,
    groupMemberships: groupMemberships.map((g) => ({
      group: g.group.name,
      kind: g.group.kind,
      fir: g.group.fir?.code ?? null,
    })),
    vatgerLeitung: vatgerLeitung ? [vatgerLeitung] : [],
    weeklyManagerRoles: weeklyManagerRoles.map((w) => ({ weekly: w.config.name, createdAt: w.createdAt })),
    cptResponsibilities,
    assignedTasks,
    notifications,
    commentsAboutUser,
    commentsWritten,
    trainingData: [...endorsements.map((e) => ({ kind: "endorsement", ...e })),
      ...soloEndorsements.map((s) => ({ kind: "solo", ...s })),
      ...familiarizations.map((f) => ({ kind: "familiarization", ...f }))],
    eventActivity,
    rosterActivity: rosterActivity.map(({ roster, actorCID, targetCID, ...a }) => ({
      event: roster.event,
      role: actorCID === cid ? (targetCID === cid ? "actor+target" : "actor") : "target",
      ...a,
    })),
    apiTokensCreated,
    blockedDatesCreated,
    eventsCreated,
    airportSubscriptions,
  };

  const hasData = !!user || Object.values(collections).some((list) => list.length > 0);
  if (!hasData) return null;

  return {
    cid,
    service: "VATGER Eventmanager",
    generatedAt: new Date().toISOString(),
    account: user
      ? {
          cid: user.cid,
          name: user.name,
          rating: user.rating,
          fir: user.fir?.code ?? null,
          emailNotificationsEnabled: user.emailNotificationsEnabled,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        }
      : null,
    ...collections,
  };
}

export type GdprDeletionResult = { found: boolean; removed: Record<string, number>; anonymized: Record<string, number> };

const BATCH = 200;

/**
 * Löscht alle Daten einer Person. Wiederholbar: Ein zweiter Aufruf findet
 * nichts mehr und ändert nichts.
 *
 * Gelöscht wird, was der Person gehört oder nur sie betrifft. Einträge, die
 * auch andere betreffen (Protokolle, Pläne, Notizen zu anderen, Tokens),
 * bleiben – ohne Name und CID der Person.
 */
export async function deleteUserData(cid: number): Promise<GdprDeletionResult> {
  const result = await prisma.$transaction(
    async (tx) => {
      const user = await tx.user.findUnique({ where: { cid }, select: { id: true, name: true } });
      const target: ScrubTarget = { cid, name: user?.name ?? null };
      const removed: Record<string, number> = {};
      const anonymized: Record<string, number> = {};
      const count = (into: Record<string, number>, key: string, n: number) => {
        if (n > 0) into[key] = (into[key] ?? 0) + n;
      };

      // --- Texte und gespeicherte Daten anonymisieren --------------------
      // Vor dem Löschen, solange Name und Verweise noch auffindbar sind.
      const textFilters = (field: string) => {
        const or: Record<string, { contains: string }>[] = [{ [field]: { contains: String(cid) } }];
        if (target.name && target.name.trim().length >= 3) or.push({ [field]: { contains: target.name.trim() } });
        return or;
      };

      const eventActivity = await tx.eventActivity.findMany({
        where: { OR: [{ actorCID: cid }, ...textFilters("summary")] },
        select: { id: true, actorCID: true, summary: true, details: true },
      });
      for (const row of eventActivity) {
        const details = scrubJson(row.details, target);
        await tx.eventActivity.update({
          where: { id: row.id },
          data: {
            actorCID: row.actorCID === cid ? null : row.actorCID,
            summary: scrubText(row.summary, target),
            details: row.details === null ? Prisma.DbNull : (details as Prisma.InputJsonValue),
          },
        });
      }
      count(anonymized, "eventActivity", eventActivity.length);

      const rosterActivity = await tx.eventRosterActivity.findMany({
        where: { OR: [{ actorCID: cid }, { targetCID: cid }, ...textFilters("summary")] },
        select: { id: true, actorCID: true, targetCID: true, summary: true, details: true },
      });
      for (const row of rosterActivity) {
        const details = scrubJson(row.details, target);
        await tx.eventRosterActivity.update({
          where: { id: row.id },
          data: {
            actorCID: row.actorCID === cid ? null : row.actorCID,
            targetCID: row.targetCID === cid ? null : row.targetCID,
            summary: scrubText(row.summary, target),
            details: row.details === null ? Prisma.DbNull : (details as Prisma.InputJsonValue),
          },
        });
      }
      count(anonymized, "rosterActivity", rosterActivity.length);

      // Benachrichtigungen an andere, in denen die Person vorkommt
      const foreignNotifications = await tx.notification.findMany({
        where: { userCID: { not: cid }, OR: [...textFilters("message"), ...textFilters("title")] },
        select: { id: true, title: true, message: true, data: true },
      });
      for (const n of foreignNotifications) {
        if (!mentions(n.title, target) && !mentions(n.message, target)) continue;
        await tx.notification.update({
          where: { id: n.id },
          data: {
            title: scrubText(n.title, target),
            message: scrubText(n.message, target),
            data: n.data === null ? Prisma.DbNull : (scrubJson(n.data, target) as Prisma.InputJsonValue),
          },
        });
        count(anonymized, "notificationsOfOthers", 1);
      }

      // Notizen über andere, in denen die Person namentlich vorkommt
      const notesMentioning = await tx.eventRosterNote.findMany({
        where: { userCID: { not: cid }, OR: textFilters("note") },
        select: { id: true, note: true },
      });
      for (const n of notesMentioning) {
        if (!mentions(n.note, target)) continue;
        await tx.eventRosterNote.update({ where: { id: n.id }, data: { note: scrubText(n.note, target) } });
        count(anonymized, "rosterNotes", 1);
      }
      const commentsMentioning = await tx.userComment.findMany({
        where: { userCID: { not: cid }, OR: textFilters("comment") },
        select: { id: true, comment: true },
      });
      for (const c of commentsMentioning) {
        if (!mentions(c.comment, target)) continue;
        await tx.userComment.update({ where: { id: c.id }, data: { comment: scrubText(c.comment, target) } });
        count(anonymized, "userComments", 1);
      }

      // Gespeicherte Pläne: Zwischenstände …
      for (let lastId = 0; ; ) {
        const snapshots = await tx.eventRosterSnapshot.findMany({
          where: { id: { gt: lastId } },
          select: { id: true, data: true },
          orderBy: { id: "asc" },
          take: BATCH,
        });
        if (snapshots.length === 0) break;
        lastId = snapshots[snapshots.length - 1].id;
        for (const s of snapshots) {
          const data = scrubRosterData(s.data, target);
          if (!jsonChanged(s.data, data)) continue;
          await tx.eventRosterSnapshot.update({ where: { id: s.id }, data: { data: data as Prisma.InputJsonValue } });
          count(anonymized, "rosterSnapshots", 1);
        }
      }
      // … und veröffentlichte Fassungen samt weggeklickter Hinweise
      for (let lastId = 0; ; ) {
        const rosters = await tx.eventRoster.findMany({
          where: { id: { gt: lastId } },
          select: { id: true, publishedData: true, dismissedWarnings: true },
          orderBy: { id: "asc" },
          take: BATCH,
        });
        if (rosters.length === 0) break;
        lastId = rosters[rosters.length - 1].id;
        for (const r of rosters) {
          const published = r.publishedData === null ? null : scrubRosterData(r.publishedData, target);
          const dismissed = r.dismissedWarnings === null ? null : scrubJson(r.dismissedWarnings, target);
          if (!jsonChanged(r.publishedData, published) && !jsonChanged(r.dismissedWarnings, dismissed)) continue;
          await tx.eventRoster.update({
            where: { id: r.id },
            data: {
              publishedData: published === null ? Prisma.DbNull : (published as Prisma.InputJsonValue),
              dismissedWarnings: dismissed === null ? Prisma.DbNull : (dismissed as Prisma.InputJsonValue),
            },
          });
          count(anonymized, "publishedRosters", 1);
        }
      }

      // Änderungsprotokolle fremder Anmeldungen (z. B. „geändert von“)
      for (let lastId = 0; ; ) {
        const signups = await tx.eventSignup.findMany({
          where: { id: { gt: lastId }, userCID: { not: cid } },
          select: { id: true, changeLog: true },
          orderBy: { id: "asc" },
          take: BATCH * 5,
        });
        if (signups.length === 0) break;
        lastId = signups[signups.length - 1].id;
        for (const s of signups) {
          if (s.changeLog === null) continue;
          const changeLog = scrubJson(s.changeLog, target);
          if (!jsonChanged(s.changeLog, changeLog)) continue;
          await tx.eventSignup.update({ where: { id: s.id }, data: { changeLog: changeLog as Prisma.InputJsonValue } });
          count(anonymized, "signupChangeLogs", 1);
        }
      }

      // --- Verweise auf die Person entfernen ----------------------------
      const nullify: [string, Promise<{ count: number }>][] = [
        ["signupDeletedBy", tx.eventSignup.updateMany({ where: { deletedBy: cid }, data: { deletedBy: null } })],
        ["taskAssignee", tx.eventTask.updateMany({ where: { assigneeCID: cid }, data: { assigneeCID: null } })],
        ["briefingAuthor", tx.eventRoster.updateMany({ where: { briefingUpdatedByCID: cid }, data: { briefingUpdatedByCID: null } })],
        ["rosterNoteAuthor", tx.eventRosterNote.updateMany({ where: { authorCID: cid }, data: { authorCID: null } })],
        ["rosterEditorAddedBy", tx.eventRosterEditor.updateMany({ where: { addedByCID: cid }, data: { addedByCID: null } })],
        ["snapshotCreator", tx.eventRosterSnapshot.updateMany({ where: { createdByCID: cid }, data: { createdByCID: null } })],
        ["cptResponsibleAddedBy", tx.cptResponsible.updateMany({ where: { addedByCID: cid }, data: { addedByCID: null } })],
        ["cptPostedBy", tx.cptStatus.updateMany({ where: { postedByCID: cid }, data: { postedByCID: null } })],
        ["userCommentAuthor", tx.userComment.updateMany({ where: { authorCID: cid }, data: { authorCID: null } })],
        ["apiTokenCreator", tx.apiToken.updateMany({ where: { createdByCID: cid }, data: { createdByCID: null } })],
      ];
      if (user) {
        nullify.push(
          ["eventCreator", tx.event.updateMany({ where: { createdById: user.id }, data: { createdById: null } })],
          ["blockedDateCreator", tx.calendarBlockedDate.updateMany({ where: { createdById: user.id }, data: { createdById: null } })]
        );
        if (target.name) {
          nullify.push([
            "cptTraineeName",
            tx.cptStatus.updateMany({ where: { traineeName: target.name }, data: { traineeName: null } }),
          ]);
        }
      }
      for (const [key, op] of nullify) count(anonymized, key, (await op).count);

      // --- Daten der Person löschen -------------------------------------
      const deletions: [string, () => Promise<{ count: number }>][] = [
        ["eventSignups", () => tx.eventSignup.deleteMany({ where: { userCID: cid } })],
        ["eventAbsences", () => tx.eventAbsence.deleteMany({ where: { userCID: cid } })],
        ["weeklySignups", () => tx.weeklyEventSignup.deleteMany({ where: { userCID: cid } })],
        ["weeklyRosterAssignments", () => tx.weeklyEventRoster.deleteMany({ where: { userCID: cid } })],
        ["rosterAssignments", () => tx.eventRosterAssignment.deleteMany({ where: { userCID: cid } })],
        ["rosterNotesAboutUser", () => tx.eventRosterNote.deleteMany({ where: { userCID: cid } })],
        ["rosterEditorRoles", () => tx.eventRosterEditor.deleteMany({ where: { userCID: cid } })],
        ["eventResponsibilities", () => tx.eventResponsible.deleteMany({ where: { userCID: cid } })],
        ["groupMemberships", () => tx.userGroup.deleteMany({ where: { userCID: cid } })],
        ["vatgerLeitung", () => tx.vATGERLeitung.deleteMany({ where: { userCID: cid } })],
        ["weeklyManagerRoles", () => tx.weeklyEventManager.deleteMany({ where: { userCID: cid } })],
        ["cptResponsibilities", () => tx.cptResponsible.deleteMany({ where: { userCID: cid } })],
        ["notifications", () => tx.notification.deleteMany({ where: { userCID: cid } })],
        ["airportSubscriptions", () => tx.airportSubscription.deleteMany({ where: { userCID: cid } })],
        ["commentsAboutUser", () => tx.userComment.deleteMany({ where: { userCID: cid } })],
        ["trainingEndorsements", () => tx.trainingEndorsementCache.deleteMany({ where: { userCID: cid } })],
        ["trainingSolos", () => tx.trainingSoloCache.deleteMany({ where: { userCID: cid } })],
        ["trainingFamiliarizations", () => tx.trainingFamiliarizationCache.deleteMany({ where: { userCID: cid } })],
      ];
      for (const [key, op] of deletions) count(removed, key, (await op()).count);

      if (user) {
        await tx.user.delete({ where: { cid } });
        removed.account = 1;
      }

      return { found: !!user || Object.keys(removed).length > 0 || Object.keys(anonymized).length > 0, removed, anonymized };
    },
    { maxWait: 10_000, timeout: 120_000 }
  );

  // Zwischengespeicherte Anmeldelisten enthalten Namen – alle verwerfen
  if (result.found) await invalidateAllCaches();
  return result;
}
