import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/getSessionUser";
import { normalizeIcaoList } from "@/lib/airportSubscriptions/rules";
import { parseEventAirports } from "@/lib/multiAirport/airportUtils";

/** Mehr braucht niemand – und es begrenzt, was ein Nutzer anlegen kann. */
const MAX_SUBSCRIPTIONS = 30;

async function currentAirports(cid: number) {
  const rows = await prisma.airportSubscription.findMany({
    where: { userCID: cid },
    select: { icao: true },
    orderBy: { icao: "asc" },
  });
  return rows.map((r) => r.icao);
}

/**
 * GET: abonnierte Flughäfen und Vorschläge (Flughäfen der letzten Events, zu
 * denen sich der Nutzer angemeldet hat, die er noch nicht abonniert hat).
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user?.cid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const cid = Number(user.cid);

  const [airports, recentSignups] = await Promise.all([
    currentAirports(cid),
    prisma.eventSignup.findMany({
      where: { userCID: cid, deletedAt: null },
      select: { event: { select: { airports: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  const subscribed = new Set(airports);
  const counts = new Map<string, number>();
  for (const s of recentSignups) {
    for (const icao of normalizeIcaoList(parseEventAirports(s.event.airports))) {
      if (!subscribed.has(icao)) counts.set(icao, (counts.get(icao) ?? 0) + 1);
    }
  }
  const suggestions = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([icao]) => icao);

  return NextResponse.json({ airports, suggestions });
}

/** PUT: { airports: string[] } ersetzt die Abos vollständig. */
export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user?.cid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const cid = Number(user.cid);

  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.airports)) {
    return NextResponse.json({ error: "airports (array) erwartet" }, { status: 400 });
  }
  const airports = normalizeIcaoList(body.airports);
  if (airports.length !== body.airports.length) {
    return NextResponse.json({ error: "Ungültiger oder doppelter ICAO-Code" }, { status: 400 });
  }
  if (airports.length > MAX_SUBSCRIPTIONS) {
    return NextResponse.json({ error: `Höchstens ${MAX_SUBSCRIPTIONS} Flughäfen` }, { status: 400 });
  }

  const existing = new Set(await currentAirports(cid));
  const added = airports.filter((icao) => !existing.has(icao));
  await prisma.$transaction([
    prisma.airportSubscription.deleteMany({ where: { userCID: cid, icao: { notIn: airports } } }),
    // upsert statt createMany+skipDuplicates: läuft auch auf der SQLite-Testdatenbank
    ...added.map((icao) =>
      prisma.airportSubscription.upsert({
        where: { userCID_icao: { userCID: cid, icao } },
        create: { userCID: cid, icao },
        update: {},
      }),
    ),
  ]);

  return NextResponse.json({ airports: await currentAirports(cid) });
}
