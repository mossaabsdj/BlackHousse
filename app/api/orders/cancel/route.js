import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { changeOrderStatus, getOrderStatusLabel, OrderStatusConflictError } from "@/lib/ordering/orders";
import { canonicalPhone, isValidPhone } from "@/lib/ordering/security";
import { notifyAdminsOrderCancelled } from "@/lib/firebase-admin";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/client-ip";
import { runAfterResponse } from "@/lib/after-response";
import { getDailyNumber } from "@/lib/ordering/daily-number";

export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60 * 1000;
const CANCELLABLE_STATUSES = ["PENDING", "CONFIRMED"];

const fail = (status, code, message, extra = {}) =>
  NextResponse.json({ code, message, ...extra }, { status });

const cancelledResponse = (order) =>
  NextResponse.json({
    success: true,
    alreadyCancelled: true,
    code: "ALREADY_CANCELLED",
    message: "Order already cancelled.",
    order: {
      reference: order.reference,
      status: "CANCELLED",
      statusLabel: getOrderStatusLabel("CANCELLED", order.fulfillment),
    },
  });

/**
 * Customer order cancellation.
 * - The customer must prove ownership: reference AND the phone used for the order.
 * - Allowed only while PENDING or CONFIRMED (before preparation starts).
 * - Idempotent: an already-cancelled order returns success.
 * Responses carry a `code`; the UI shows its own translated message.
 */
export async function POST(request) {
  const ip = getClientIp(request);
  const ipLimit = await rateLimit("cancel-ip", ip, { limit: 20, windowMs: WINDOW_MS });
  if (!ipLimit.success) {
    return fail(429, "RATE_LIMITED", "Too many requests.", { retryAfter: ipLimit.retryAfter });
  }

  let body;
  try {
    const raw = await request.text();
    if (raw.length > 2_000) return fail(413, "PAYLOAD_TOO_LARGE", "Payload too large");
    body = JSON.parse(raw);
  } catch {
    return fail(400, "INVALID_JSON", "Invalid JSON.");
  }

  const reference = typeof body?.reference === "string" ? body.reference.trim().toUpperCase() : "";
  const phone = canonicalPhone(body?.phone);

  if (!reference) return fail(400, "MISSING_REFERENCE", "Order reference is required.");
  if (!isValidPhone(phone)) return fail(400, "INVALID_PHONE", "A valid phone number is required.");

  const refLimit = await rateLimit("cancel-ref", reference, { limit: 10, windowMs: WINDOW_MS });
  if (!refLimit.success) {
    return fail(429, "RATE_LIMITED", "Too many attempts for this order.", { retryAfter: refLimit.retryAfter });
  }

  const order = await prisma.order.findUnique({ where: { reference } });

  // Same answer for "unknown reference" and "wrong phone": no way to probe references.
  if (!order || canonicalPhone(order.customerPhone) !== phone) {
    return fail(404, "NOT_FOUND", "Order not found.");
  }

  const currentStatus = String(order.status).toUpperCase();
  if (currentStatus === "CANCELLED") return cancelledResponse(order);
  if (!CANCELLABLE_STATUSES.includes(currentStatus)) {
    return fail(422, "ORDER_NOT_CANCELLABLE", "Preparation has already started.");
  }

  try {
    const updated = await changeOrderStatus(reference, "CANCELLED", {
      cancelledBy: "CUSTOMER",
      expectedStatus: CANCELLABLE_STATUSES,
    });

    // Push to admins after the response (kept alive by `after`).
    runAfterResponse("admin-cancel-push", async () => {
      const dailyNumber = await getDailyNumber(prisma, order).catch(() => null);
      await notifyAdminsOrderCancelled(
        { ...order, dailyNumber },
        { eventId: `evt_order_cancelled_${reference}` }
      );
    });

    return NextResponse.json({
      success: true,
      code: "CANCELLED",
      message: "Order cancelled.",
      order: {
        reference: updated.reference,
        status: updated.status,
        statusLabel: getOrderStatusLabel(updated.status, updated.fulfillment),
      },
    });
  } catch (err) {
    if (err instanceof OrderStatusConflictError) {
      if (err.code === "ORDER_ALREADY_CANCELLED") return cancelledResponse(order);
      const code = err.code === "ORDER_STATUS_CONFLICT" ? "ORDER_NOT_CANCELLABLE" : err.code;
      return fail(409, code, err.message, { currentStatus: err.currentStatus });
    }
    console.error("[orders/cancel] Error cancelling order:", err);
    return fail(500, "INTERNAL_ERROR", "Could not cancel the order.");
  }
}
