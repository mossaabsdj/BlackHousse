import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/auth";
import { sendTestNotification } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

/**
 * POST /api/notifications/test
 * Admin-only test endpoint to trigger a sample push notification
 */
export async function POST(request) {
  try {
    const auth = await requireAdmin(request);
    if (!auth.ok) {
      return NextResponse.json(
        { code: "UNAUTHORIZED", message: "Admin session required." },
        { status: auth.status }
      );
    }

    const body = await request.json().catch(() => ({}));
    const targetToken = body?.token;

    if (!targetToken || typeof targetToken !== "string") {
      return NextResponse.json(
        { code: "MISSING_TOKEN", message: "Missing FCM token." },
        { status: 400 }
      );
    }

    const result = await sendTestNotification(targetToken);

    if (!result.success) {
      return NextResponse.json(
        { code: "DELIVERY_FAILED", message: result.error || "Push delivery failed." },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true, result });
  } catch (error) {
    console.error("[notifications/test] Error:", error);
    return NextResponse.json(
      { code: "SERVER_ERROR", message: "Could not send the test push." },
      { status: 500 }
    );
  }
}

