import { reportServerError } from "@/lib/server-error";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

import { productCache } from "@/lib/product-cache";
import { publicProductInclude, toPublicProduct } from "@/lib/public-product";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const menu = await productCache.list("menu", request, async () => {
      const categories = await prisma.category.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        include: {
          products: {
            where: { isActive: true },
            orderBy: { sortOrder: "asc" },
            include: publicProductInclude,
          },
        },
      });
      return {
        categories: categories.map((c) => ({ id: c.id, name: c.name })),
        products: categories.flatMap((c) => c.products.map(toPublicProduct)),
      };
    });
    return NextResponse.json(menu);
  } catch (e) {
    reportServerError("/api/products", e);
    return NextResponse.json({ code: "SERVER_ERROR", message: "Could not load the menu" }, { status: 500 });
  }
}