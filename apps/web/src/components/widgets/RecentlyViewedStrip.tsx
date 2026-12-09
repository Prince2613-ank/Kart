"use client";

import type { ProductCardSummary } from "@kart/shared";
import { useEffect, useState } from "react";
import { getRecentlyViewed } from "@/lib/commerceClient";
import { ProductTile } from "./ProductTile";

export function RecentlyViewedStrip({ excludeVariantId }: { excludeVariantId?: string }) {
  const [items, setItems] = useState<ProductCardSummary[]>([]);

  useEffect(() => {
    const list = getRecentlyViewed().filter((i) => i.variantId !== excludeVariantId);
    setItems(list.slice(0, 4));
  }, [excludeVariantId]);

  if (items.length === 0) return null;

  return (
    <section className="rounded-sm border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-bold text-gray-900 sm:text-lg">Recently Viewed</h2>
        <span className="text-xs text-gray-500">Based on your browsing history</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((product) => (
          <ProductTile key={product.variantId} product={product} />
        ))}
      </div>
    </section>
  );
}
