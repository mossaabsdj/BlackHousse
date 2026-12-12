import { reportServerError } from "@/lib/server-error";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

import { productCache } from "@/lib/product-cache";
import { publicProductInclude, toPublicProduct } from "@/lib/public-product";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const product = await productCache.product(id, async () => {
      const row = await prisma.product.findFirst({
        where: { id, isActive: true, category: { isActive: true } },
        include: publicProductInclude,
      });
      return row ? toPublicProduct(row) : null;
    });
    if (!product) return NextResponse.json({ code: "NOT_FOUND", message: "Product not found" }, { status: 404 });
    return NextResponse.json(product);
  } catch (e) {
    reportServerError("/api/products/[id]", e);
    return NextResponse.json({ code: "SERVER_ERROR", message: "Could not load the product" }, { status: 500 });
  }
}
