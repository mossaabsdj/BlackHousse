import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const fail = (status, code, message) => NextResponse.json({ code, message }, { status });

/**
 * POST /api/notifications/unsubscribe  { token, role: "ADMIN" | "CLIENT" }
 *
 * The same browser token can serve both roles (e.g. the restaurant tablet), so
 * turning one role off must not silently turn the other off:
 * - CLIENT off: removes the customer link; the row is deleted only if it is not an admin device.
 * - ADMIN off:  removes admin alerts; the row is kept as a customer device if it has a customer link.
 */
export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!token) return fail(400, "INVALID_TOKEN", "Missing FCM token.");

    const role = body.role === "ADMIN" ? "ADMIN" : "CLIENT";
    const sub = await prisma.pushSubscription.findUnique({ where: { token } });
    if (!sub) return NextResponse.json({ success: true });

    if (role === "CLIENT") {
      if (sub.role === "ADMIN") {
        await prisma.pushSubscription.update({
          where: { token },
          data: { orderReference: null, customerPhone: null },
        });
      } else {
        await prisma.pushSubscription.delete({ where: { token } });
      }
    } else if (sub.orderReference || sub.customerPhone) {
      await prisma.pushSubscription.update({
        where: { token },
        data: { role: "CLIENT", adminEmail: null },
      });
    } else {
      await prisma.pushSubscription.delete({ where: { token } });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[notifications/unsubscribe] Error:", error);
    return fail(500, "SERVER_ERROR", "Could not remove the push subscription.");
  }
}
