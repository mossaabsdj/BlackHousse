import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { admin, json, HttpError } from "@/lib/admin/http";
import { ORDER_INCLUDE, STATUS_LABELS, getOrderStatusLabel } from "@/lib/ordering/orders";
import { canonicalPhone, generateReference } from "@/lib/ordering/security";
import { syncOrderCreated } from "@/lib/firebase-admin";
import { getDailyNumber, getDailyNumbers } from "@/lib/ordering/daily-number";
import { runAfterResponse } from "@/lib/after-response";
import { parseMonths, monthsWhere } from "@/lib/admin/months";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 20;

export const toAdminOrder = (o) => ({
  id: o.id,
  reference: o.reference,
  dailyNumber: o.dailyNumber ?? null,
  status: o.status,
  statusLabel: getOrderStatusLabel(o.status, o.fulfillment),
  fulfillment: o.fulfillment === "DELIVERY" ? "delivery" : "pickup",
  customerName: o.customerName,
  customerPhone: o.customerPhone,
  municipalityName: o.municipalityName,
  address: o.address,
  notes: o.notes,
  subtotal: o.subtotal,
  deliveryFee: o.deliveryFee,
  total: o.total,
  createdAt: o.createdAt.toISOString(),
  updatedAt: o.updatedAt ? o.updatedAt.toISOString() : o.createdAt.toISOString(),
  items: o.items.map((i) => ({
    name: i.productName,
    quantity: i.quantity,
    options: i.options.map((x) => x.optionName),
    total: i.lineTotal,
  })),
});

// GET /api/admin/orders?scope=active&status=PENDING&q=ahmed&page=1&from=...&to=...
export const GET = admin(async ({ request }) => {
  const sp = new URL(request.url).searchParams;
  const scope = sp.get("scope"); // "active" | "history" | null
  const status = sp.get("status");
  const q = (sp.get("q") || "").trim().slice(0, 60);
  const from = sp.get("from");
  const to = sp.get("to");
  const months = parseMonths(sp.get("months"));
  const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(5, parseInt(sp.get("pageSize") || String(PAGE_SIZE), 10) || PAGE_SIZE));

  const conditions = [];

  // Status and Scope filtering
  if (status && Object.prototype.hasOwnProperty.call(STATUS_LABELS, status)) {
    conditions.push({ status });
  } else if (scope === "active") {
    // Active orders plus recently cancelled orders (last 24 hours) so admin can inspect and dismiss them
    const recentCancelledCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    conditions.push({
      OR: [
        { status: { notIn: ["COMPLETED", "CANCELLED"] } },
        { status: "CANCELLED", updatedAt: { gte: recentCancelledCutoff } },
      ],
    });
  } else if (scope === "history") {
    // Only completed or cancelled orders
    conditions.push({ status: { in: ["COMPLETED", "CANCELLED"] } });
  }

  // Search filter
  if (q) {
    conditions.push({
      OR: [
        { reference: { contains: q.toUpperCase() } },
        { customerName: { contains: q, mode: "insensitive" } },
        { customerPhone: { contains: canonicalPhone(q) } },
      ],
    });
  }

  // Date range filter
  if (months.length) {
    conditions.push(monthsWhere("createdAt", months));
  } else if (from || to) {
    const dateFilter = {};
    if (from) dateFilter.gte = new Date(from.includes("T") ? from : `${from}T00:00:00.000Z`);
    if (to) dateFilter.lte = new Date(to.includes("T") ? to : `${to}T23:59:59.999Z`);
    conditions.push({ createdAt: dateFilter });
  }

  const where = conditions.length > 0 ? { AND: conditions } : {};

  const [rows, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.order.count({ where }),
  ]);

  let historySummary = null;
  if (scope === "history") {
    const [completedAgg, cancelledCount] = await Promise.all([
      prisma.order.aggregate({
        where: { ...where, status: "COMPLETED" },
        _sum: { total: true },
        _count: { _all: true },
      }),
      prisma.order.count({
        where: { ...where, status: "CANCELLED" },
      }),
    ]);
    historySummary = {
      completedCount: completedAgg._count._all || 0,
      completedRevenue: completedAgg._sum.total || 0,
      cancelledCount,
      totalCount: (completedAgg._count._all || 0) + cancelledCount,
    };
  }

  // "Order of the day" numbers, based on the restaurant's local day (not UTC)
  const dailyNumberMap = await getDailyNumbers(prisma, rows);

  // Filter available statuses by scope for UI dropdowns
  let availableStatuses = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }));
  if (scope === "active") {
    availableStatuses = availableStatuses.filter((s) => !["COMPLETED", "CANCELLED"].includes(s.value));
  } else if (scope === "history") {
    availableStatuses = availableStatuses.filter((s) => ["COMPLETED", "CANCELLED"].includes(s.value));
  }

  return json({
    items: rows.map((r) => toAdminOrder({ ...r, dailyNumber: dailyNumberMap.get(r.id) ?? null })),
    total,
    page,
    pageSize,
    summary: historySummary,
    statuses: availableStatuses,
    allStatuses: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
  });
});

// POST /api/admin/orders - quick order typed in by staff (counter / phone order).
// Deliberately simple: staff are trusted, so no option-rule checks, no idempotency
// dance and NO admin notification (no push, no chime, no auto-print, no auto-confirm
// on the other screens: they just refresh their list silently).
export const POST = admin(async ({ body }) => {
  const rawItems = Array.isArray(body?.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw new HttpError(422, "NO_ITEMS", "Add at least one item.");
  }

  const text = (v, max) => String(v ?? "").trim().slice(0, max);
  const int = (v) => Math.max(0, Math.round(Number(v) || 0));

  const fulfillment = body?.fulfillment === "DELIVERY" ? "DELIVERY" : "PICKUP";
  const isDelivery = fulfillment === "DELIVERY";
  const deliveryFee = isDelivery ? int(body?.deliveryFee) : 0;
  const status = Object.prototype.hasOwnProperty.call(STATUS_LABELS, body?.status) ? body.status : "CONFIRMED";

  const items = rawItems.map((it) => {
    const quantity = Math.max(1, int(it?.quantity) || 1);
    const unitPrice = int(it?.unitPrice);
    return {
      productId: typeof it?.productId === "string" && it.productId ? it.productId : null,
      productName: text(it?.name || it?.productName, 120) || "Article",
      unitPrice,
      quantity,
      lineTotal: unitPrice * quantity,
      options: {
        create: (Array.isArray(it?.options) ? it.options : [])
          .map((opt) => ({
            groupName: text(typeof opt === "object" ? opt?.groupName : "", 80) || "Options",
            optionName: text(typeof opt === "string" ? opt : opt?.name || opt?.optionName, 80),
            price: typeof opt === "object" ? int(opt?.price) : 0,
          }))
          .filter((o) => o.optionName),
      },
    };
  });

  const subtotal = items.reduce((sum, it) => sum + it.lineTotal, 0);

  const order = await prisma.order.create({
    data: {
      reference: generateReference(),
      status,
      fulfillment,
      customerName: text(body?.customerName, 80) || "Client",
      customerPhone: canonicalPhone(text(body?.customerPhone, 20)),
      municipalityName: isDelivery ? text(body?.municipalityName, 80) || null : null,
      address: isDelivery ? text(body?.address, 300) || null : null,
      notes: text(body?.notes, 300) || null,
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      idempotencyKey: crypto.randomUUID(),
      requestHash: "admin-quick-order",
      items: { create: items },
      history: { create: { status } },
    },
    include: ORDER_INCLUDE,
  });

  order.dailyNumber = await getDailyNumber(prisma, order).catch(() => null);

  // Silent sync: other dashboards refresh, nobody is notified.
  runAfterResponse("admin-order-sync", () => syncOrderCreated(order, { source: "admin" }));

  return json({ order: toAdminOrder(order) }, 201);
});
