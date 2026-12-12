import { BUSINESS_UTC_OFFSET } from "../realtime/config.js";

/**
 * "Order of the day" number (#1, #2, ...).
 *
 * It is derived from the order's rank among the orders created on the same
 * LOCAL business day (restaurant time zone, not UTC), so it is stable, never
 * stored twice, and identical everywhere it is shown (list, ticket, push, tracking).
 */

function offsetMinutes(offset = BUSINESS_UTC_OFFSET) {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(String(offset).trim());
  if (!m) return 60;
  const sign = m[1] === "-" ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3]));
}

/** "YYYY-MM-DD" of the local business day containing `date`. */
export function businessDayKey(date = new Date(), offset = BUSINESS_UTC_OFFSET) {
  const shifted = new Date(new Date(date).getTime() + offsetMinutes(offset) * 60_000);
  return shifted.toISOString().slice(0, 10);
}

/** [start, end] instants (UTC Date objects) of the local business day containing `date`. */
export function businessDayRange(date = new Date(), offset = BUSINESS_UTC_OFFSET) {
  const key = businessDayKey(date, offset);
  const start = new Date(new Date(`${key}T00:00:00.000Z`).getTime() - offsetMinutes(offset) * 60_000);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
  return { key, start, end };
}

/** Daily number for one order (needs id + createdAt). */
export async function getDailyNumber(prisma, order) {
  if (!order?.createdAt) return null;
  const { start } = businessDayRange(order.createdAt);
  const before = await prisma.order.count({
    where: {
      createdAt: { gte: start, lte: order.createdAt },
      // Match the batch ordering when multiple checkouts share a millisecond.
      OR: [{ createdAt: { lt: order.createdAt } }, { id: { lt: order.id } }],
    },
  });
  return before + 1;
}

/** Map<orderId, dailyNumber> for a list of orders (one query per distinct day). */
export async function getDailyNumbers(prisma, orders) {
  const result = new Map();
  if (!orders?.length) return result;

  const days = new Map();
  for (const o of orders) {
    const range = businessDayRange(o.createdAt);
    days.set(range.key, range);
  }

  const dayOrders = await prisma.order.findMany({
    where: { OR: [...days.values()].map((r) => ({ createdAt: { gte: r.start, lte: r.end } })) },
    select: { id: true, createdAt: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const counters = new Map();
  for (const d of dayOrders) {
    const key = businessDayKey(d.createdAt);
    const n = (counters.get(key) || 0) + 1;
    counters.set(key, n);
    result.set(d.id, n);
  }
  return result;
}
