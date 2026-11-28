import { NextRequest, NextResponse } from "next/server";
import { checkGdprAuth, parseCid } from "@/lib/gdpr/gdprAuth";
import { deleteUserData, exportUserData } from "@/lib/gdpr/userData";

/**
 * DSGVO-Endpunkte für die VATGER-Homepage.
 *
 *   GET    /api/gdpr-removal/{cid}  → 200 mit allen Daten der Person
 *                                     bzw. 200 {"message":"no account"}
 *   DELETE /api/gdpr-removal/{cid}  → 200, sobald keine Daten mehr vorliegen
 *
 * Header: `Authorization: Token <ADMIN_API_TOKEN>`. Details: docs/GDPR.md
 */

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

async function guard(req: NextRequest, params: Promise<{ cid: string }>) {
  const auth = checkGdprAuth(req.headers.get("authorization"));
  if (auth === "unconfigured") return { error: json({ error: "GDPR endpoint not configured" }, 503) };
  if (auth === "denied") return { error: json({ error: "Unauthorized" }, 401) };
  const cid = parseCid((await params).cid);
  if (cid === null) return { error: json({ error: "Invalid CID" }, 400) };
  return { cid };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ cid: string }> }) {
  const checked = await guard(req, params);
  if ("error" in checked) return checked.error;
  try {
    const data = await exportUserData(checked.cid);
    return json(data ?? { message: "no account" });
  } catch (err) {
    console.error("[GDPR] Export failed", err);
    return json({ error: "Export failed" }, 500);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ cid: string }> }) {
  const checked = await guard(req, params);
  if ("error" in checked) return checked.error;
  try {
    const result = await deleteUserData(checked.cid);
    console.log(`[GDPR] Deletion request handled (${result.found ? "data removed" : "no data"})`);
    if (!result.found) return json({ message: "no account" });
    return json({ message: "deleted", removed: result.removed, anonymized: result.anonymized });
  } catch (err) {
    // Kein 200: Die Homepage soll erkennen, dass noch Daten vorliegen
    console.error("[GDPR] Deletion failed", err);
    return json({ error: "Deletion failed" }, 500);
  }
}
