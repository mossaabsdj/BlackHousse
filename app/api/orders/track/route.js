import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeTracking, ORDER_INCLUDE } from "@/lib/ordering/orders";
import { canonicalPhone, isValidPhone } from "@/lib/ordering/security";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/client-ip";
import { getDailyNumbers } from "@/lib/ordering/daily-number";

export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60 * 1000;
// Order tracking is limited to orders created within the last 6 hours
const TRACK_WINDOW_HOURS = 6;

const fail = (status, code, message, extra = {}) =>
  NextResponse.json({ code, message, ...extra }, { status });

/**
 * Public order tracking.
 * The phone number used for the order is REQUIRED (a reference alone is not enough,
 * so knowing a reference never reveals a customer's name, phone or address).
 * An optional reference narrows the result to one order.
 */
export async function POST(request) {
  const ipLimit = await rateLimit("track-ip", getClientIp(request), { limit: 60, windowMs: WINDOW_MS });
  if (!ipLimit.success) return fail(429, "RATE_LIMITED", "Too many requests", { retryAfter: ipLimit.retryAfter });

  let body;
  try {
    const raw = await request.text();
    if (raw.length > 2_000) return fail(413, "PAYLOAD_TOO_LARGE", "Payload too large");
    body = JSON.parse(raw);
  } catch {
    return fail(400, "INVALID_JSON", "Invalid JSON");
  }

  const phone = canonicalPhone(body?.phone);
  const reference = typeof body?.reference === "string" ? body.reference.trim().toUpperCase() : "";

  if (!isValidPhone(phone)) return fail(400, "INVALID_PHONE", "A valid phone number is required");

  const phoneLimit = await rateLimit("track-phone", phone, { limit: 40, windowMs: WINDOW_MS });
  if (!phoneLimit.success) {
    return fail(429, "RATE_LIMITED", "Too many requests", { retryAfter: phoneLimit.retryAfter });
  }

  const since = new Date(Date.now() - TRACK_WINDOW_HOURS * 60 * 60 * 1000);

  const orders = await prisma.order.findMany({
    where: {
      createdAt: { gte: since },
      status: { notIn: ["COMPLETED"] },
      customerPhone: phone,
      ...(reference ? { reference } : {}),
    },
    include: ORDER_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const numbers = await getDailyNumbers(prisma, orders).catch(() => new Map());

  return NextResponse.json(
    { orders: orders.map((o) => serializeTracking({ ...o, dailyNumber: numbers.get(o.id) ?? null })) },
    { headers: { "Cache-Control": "no-store" } }
  );
}
