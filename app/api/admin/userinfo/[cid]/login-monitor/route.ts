import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/getSessionUser";
import { hasAdminAccess } from "@/lib/acl/permissions";
import { getControllerLoginMonitorInfo } from "@/lib/loginMonitor/controllerStatus";

/**
 * GET /api/admin/userinfo/{cid}/login-monitor
 *
 * Roster, S1-Theory-Roster und Moodle-Kursstatus aus dem VATGER Login-Monitor
 * für die Controller-Info-Seite. Eigener Endpunkt, weil der Login-Monitor beim
 * ersten Abruf langsam sein kann – die übrige Seite wartet so nicht darauf.
 * Ist er aus oder nicht erreichbar, steht das im jeweiligen `status`.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ cid: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  if (!(await hasAdminAccess(Number(user.cid)))) {
    return NextResponse.json({ error: "Forbidden - Admin access required" }, { status: 403 });
  }

  const cid = Number((await params).cid);
  if (!Number.isSafeInteger(cid) || cid <= 0) {
    return NextResponse.json({ error: "Invalid CID" }, { status: 400 });
  }

  const info = await getControllerLoginMonitorInfo(cid);
  return NextResponse.json(info, { headers: { "Cache-Control": "no-store" } });
}
