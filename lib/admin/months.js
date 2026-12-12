// Month-list filter shared by the admin APIs: ?months=2026-01,2026-03,2026-04
// Bounds are UTC, like the existing from/to filters.

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MAX_MONTHS = 120;

/** "2026-03,2026-01" → [24312, 24314] (sorted unique month indexes: year*12 + month0). */
export function parseMonths(value) {
  if (!value) return [];
  const set = new Set();
  for (const part of String(value).split(",")) {
    const m = MONTH_RE.exec(part.trim());
    if (m) set.add(Number(m[1]) * 12 + Number(m[2]) - 1);
    if (set.size >= MAX_MONTHS) break;
  }
  return [...set].sort((a, b) => a - b);
}

export const monthStart = (i) => new Date(Date.UTC(Math.floor(i / 12), i % 12, 1));
export const monthEnd = (i) => new Date(Date.UTC(Math.floor(i / 12), (i % 12) + 1, 0, 23, 59, 59, 999));

/** Consecutive months merged into [{ gte, lte }] ranges. */
export function monthRanges(months) {
  const ranges = [];
  for (const i of months) {
    const last = ranges[ranges.length - 1];
    if (last && last.to === i - 1) last.to = i;
    else ranges.push({ from: i, to: i });
  }
  return ranges.map((r) => ({ gte: monthStart(r.from), lte: monthEnd(r.to) }));
}

/** Prisma condition: `field` falls in one of the months. */
export function monthsWhere(field, months) {
  const ranges = monthRanges(months);
  if (ranges.length === 1) return { [field]: ranges[0] };
  return { OR: ranges.map((r) => ({ [field]: r })) };
}

/** True when the date (UTC) is in one of the months. */
export function inMonths(date, months) {
  const d = new Date(date);
  return months.includes(d.getUTCFullYear() * 12 + d.getUTCMonth());
}

/** Months to compare against: the block just before when consecutive, else the same months one year earlier. */
export function previousMonths(months) {
  if (!months.length) return [];
  const contiguous = months[months.length - 1] - months[0] === months.length - 1;
  const shift = contiguous ? months.length : 12;
  return months.map((i) => i - shift);
}
