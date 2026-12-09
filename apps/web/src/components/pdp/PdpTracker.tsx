"use client";

import type { ProductCardSummary } from "@kart/shared";
import { useEffect } from "react";
import { recordRecentlyViewed } from "@/lib/commerceClient";

export function PdpTracker({ item }: { item: ProductCardSummary }) {
  useEffect(() => {
    recordRecentlyViewed(item);
  }, [item]);

  return null;
}
