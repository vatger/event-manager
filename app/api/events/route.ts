import { NextResponse } from "next/server";
import { scheduleSignupOpenNotification } from "@/lib/airportSubscriptions/notify";
import { logEventActivity } from "@/lib/events/eventActivity";
import { statusLabel } from "@/lib/events/eventActivityFormat";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getUserWithPermissions, isVatgerEventleitung, userHasFirPermission, hasAdminAccess } from "@/lib/acl/permissions";
import { getSessionUser } from "@/lib/getSessionUser";
import { getTaskTemplatesForFir, calculateDeadline } from "@/config/taskTemplates";

// --- Validation Schema für Events ---
const eventSchema = z.object({
  name: z.string().min(3).max(100),
  description: z.string().max(2000).optional(),
  bannerUrl: z.string().optional(),
  startTime: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: "Invalid date format for startTime",
  }),
  endTime: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: "Invalid date format for endTime",
  }),
  airports: z.array(z.string().length(4, "ICAO must be 4 letters")),
  signupDeadline: z
    .string()
    .refine((val) => !val || !isNaN(Date.parse(val)), {
      message: "Invalid date format for signupDeadline",
    }).optional().nullable(),
  signupSlotMinutes: z.number().int().refine((val) => [15, 30].includes(val), {
    message: "signupSlotMinutes must be 15 or 30",
  }).optional().nullable(),
  staffedStations: z.array(z.string()).optional(),
  status: z.enum(["PLANNING", "SIGNUP_OPEN", "SIGNUP_CLOSED", "ROSTER_PUBLISHED", "DRAFT", "CANCELLED"]).optional(),
  firCode: z.string().nullable().optional(),
});

// --- GET: Alle Events (Admin-Bereich) ---
export async function GET(req: Request) {
  if (!prisma) {
    return new Response("Service unavailable", { status: 503 });
  }
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  // Restrict to admin-level users (FIR managers, VATGER leads, weekly managers)
  const isAdmin = await hasAdminAccess(Number(user.cid));
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const firCode = searchParams.get("fir");

  let where = {};
  if (firCode && firCode !== "ALL") {
    where = { firCode };
  }

  try {
    const url = new URL(req.url);
    const userCIDParam = url.searchParams.get("userCID");
    const parsedCID = userCIDParam ? parseInt(userCIDParam, 10) : NaN;
    const userCID = Number.isNaN(parsedCID) ? null : parsedCID;

    const events = await prisma.event.findMany({
      orderBy: { startTime: "asc" },
      where,
      include: {
      _count: {
        select: {
        signups: {
          where: { deletedAt: null },
        },
        absences: true,
        },
      },
      responsibles: { include: { user: { select: { cid: true, name: true } } } },
      },
    });

    let signedSet: Set<number> | null = null;
    if (userCID !== null) {
      const eventIds = events.map((e) => e.id);
      if (eventIds.length > 0) {
        const signups = await prisma.eventSignup.findMany({
          where: {
            userCID,
            eventId: { in: eventIds },
            deletedAt: null, // Exclude soft-deleted signups
          },
          select: { eventId: true },
        });
        signedSet = new Set(signups.map((s) => s.eventId));
      } else {
        signedSet = new Set();
      }
    }

    const result = events.map(({ _count, responsibles, ...event }) => ({
      ...event,
      registrations: _count?.signups ?? 0,
      absences: _count?.absences ?? 0,
      responsibles: responsibles.map((r) => r.user),
      ...(signedSet ? { isSignedUp: signedSet.has(event.id) } : {}),
    }));

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// --- POST: Neues Event erstellen ---
export async function POST(req: Request) {
  if (!prisma) {
    return new Response("Service unavailable", { status: 503 });
  }
  try {
    const session = await getServerSession(authOptions);
    if(!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    
    const body = await req.json();
    const parsed = eventSchema.safeParse(body);
    if (!parsed.success) {
      console.log("Validation errors:", parsed.error.flatten().fieldErrors);
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const user = await getUserWithPermissions(Number(session.user.cid))
    const fir = parsed.data.firCode || user?.fir?.code
    if(!fir) return NextResponse.json({ error: "Unauthorized", message: "Invalid FIR" }, { status: 401 });
    
    if (await userHasFirPermission(Number(session.user.cid), fir, "event.create") === false && await isVatgerEventleitung(Number(session.user.cid)) === false) {
      return NextResponse.json({ error: "Unauthorized", message: "You have no permission to create events (in this FIR)" }, { status: 401 });
    }

    const event = await prisma.event.create({
      data: {
        name: parsed.data.name,
        description: parsed.data.description || "",
        bannerUrl: parsed.data.bannerUrl || null,
        startTime: new Date(parsed.data.startTime),
        endTime: new Date(parsed.data.endTime),
        airports: parsed.data.airports,
        signupDeadline: parsed.data.signupDeadline
          ? new Date(parsed.data.signupDeadline)
          : null,
        signupSlotMinutes: parsed.data.signupSlotMinutes ?? 30,
        staffedStations: parsed.data.staffedStations || [],
        status: parsed.data.status || "PLANNING",
        createdById: parseInt(session.user.id),
        firCode: fir,
      },
    });

    // Auto-create standard tasks from FIR templates
    const templates = getTaskTemplatesForFir(fir);
    if (templates.length > 0) {
      await prisma.$transaction(
        templates.map((tmpl) =>
          prisma.eventTask.create({
            data: {
              eventId: event.id,
              type: tmpl.type,
              title: tmpl.title,
              description: tmpl.description,
              dueDate: calculateDeadline(event.startTime, tmpl.deadlineDaysBefore),
            },
          })
        )
      );
    }

    await logEventActivity({
      eventId: event.id,
      actorCID: Number(session.user.cid),
      category: "details",
      action: "event_created",
      summary: `Event angelegt (${statusLabel(event.status)})`,
    });

    // Direkt mit offener Anmeldung angelegt: Flughafen-Abonnenten informieren.
    scheduleSignupOpenNotification(event.id, event.status);

    return NextResponse.json(event, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
