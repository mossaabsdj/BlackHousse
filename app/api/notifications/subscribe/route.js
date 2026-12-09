import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin/auth";
import { canonicalPhone } from "@/lib/ordering/security";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/client-ip";

export const dynamic = "force-dynamic";

const fail = (status, code, message) => NextResponse.json({ code, message }, { status });

/**
 * POST /api/notifications/subscribe
 * { token, role: "ADMIN" | "CLIENT", orderReference?, customerPhone? }
 *
 * - ADMIN: requires a signed-in admin session.
 * - CLIENT: must prove ownership of an order -> orderReference AND the phone used
 *   for that order. Without this, anyone could subscribe to a stranger's order
 *   updates by typing their phone number.
 * - One browser = one FCM token = one row. A device that is both an admin device
 *   and a customer device keeps role ADMIN and also gets its customer link.
 */
export async function POST(request) {
  try {
    const limit = await rateLimit("push-subscribe", getClientIp(request), {
      limit: 30,
      windowMs: 10 * 60 * 1000,
    });
    if (!limit.success) return fail(429, "RATE_LIMITED", "Too many requests.");

    const body = await request.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (token.length < 10 || token.length > 4096) {
      return fail(400, "INVALID_TOKEN", "Invalid or missing FCM token.");
    }

    const requestedRole = body.role === "ADMIN" ? "ADMIN" : "CLIENT";
    const userAgent = request.headers.get("user-agent")?.slice(0, 500) || null;
    const existing = await prisma.pushSubscription.findUnique({ where: { token } });

    if (requestedRole === "ADMIN") {
      const auth = await requireAdmin(request);
      if (!auth.ok) return fail(auth.status, "UNAUTHORIZED", "Admin session required.");

      const sub = await prisma.pushSubscription.upsert({
        where: { token },
        create: { token, role: "ADMIN", adminEmail: auth.token.email || null, userAgent },
        update: { role: "ADMIN", adminEmail: auth.token.email || null, userAgent, updatedAt: new Date() },
      });
      return NextResponse.json({ success: true, role: sub.role });
    }

    // CLIENT: verify the order belongs to this phone.
    const orderReference =
      typeof body.orderReference === "string" ? body.orderReference.trim().toUpperCase() : "";
    const phone = canonicalPhone(body.customerPhone);
    if (!orderReference || !phone) {
      return fail(400, "ORDER_PROOF_REQUIRED", "Order reference and phone are required.");
    }

    const order = await prisma.order.findUnique({
      where: { reference: orderReference },
      select: { reference: true, customerPhone: true },
    });
    if (!order || canonicalPhone(order.customerPhone) !== phone) {
      return fail(404, "ORDER_NOT_FOUND", "Order not found.");
    }

    const sub = await prisma.pushSubscription.upsert({
      where: { token },
      create: {
        token,
        role: "CLIENT",
        orderReference: order.reference,
        customerPhone: order.customerPhone,
        userAgent,
      },
      update: {
        // never downgrade an admin device
        role: existing?.role === "ADMIN" ? "ADMIN" : "CLIENT",
        orderReference: order.reference,
        customerPhone: order.customerPhone,
        userAgent,
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({ success: true, role: sub.role, orderReference: sub.orderReference });
  } catch (error) {
    console.error("[notifications/subscribe] Error:", error);
    return fail(500, "SERVER_ERROR", "Could not save the push subscription.");
  }
}
