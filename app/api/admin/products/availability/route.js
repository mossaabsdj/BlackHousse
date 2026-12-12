import { productCache } from "@/lib/product-cache";
import { prisma } from "@/lib/prisma";
import { admin, json, HttpError } from "@/lib/admin/http";
import { syncProductChange } from "@/lib/firebase-admin";
import { runAfterResponse } from "@/lib/after-response";

export const dynamic = "force-dynamic";

const counts = async () => {
  const [total, available] = await Promise.all([
    prisma.product.count(),
    prisma.product.count({ where: { available: true } }),
  ]);
  return { total, available, open: available > 0 };
};

// Restaurant open/closed state, derived from product availability.
export const GET = admin(async () => json(await counts()));

// Bulk switch: { available: false } closes the restaurant (nothing orderable),
// { available: true } reopens it (every product orderable again).
export const POST = admin(async ({ body }) => {
  if (typeof body?.available !== "boolean") {
    throw new HttpError(422, "VALIDATION_ERROR", "Données invalides", { available: "invalid" });
  }
  const available = body.available;

  const changed = await prisma.product.findMany({
    where: { available: !available },
    select: { id: true },
  });
  if (changed.length) {
    await prisma.product.updateMany({
      where: { id: { in: changed.map((p) => p.id) } },
      data: { available },
    });
    await productCache.invalidate();
  }

  // Push the change to the customer menus in real time (small batches).
  runAfterResponse("products-bulk-availability", async () => {
    for (let i = 0; i < changed.length; i += 10) {
      await Promise.all(changed.slice(i, i + 10).map((p) => syncProductChange(p.id, { available })));
    }
  });

  return json({ ...(await counts()), changed: changed.length });
});
