"use client";

import { Scale, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { clearCompareItems, type CompareLocalItem, getCompareItems } from "@/lib/commerceClient";

export function CompareTray() {
  const [items, setItems] = useState<CompareLocalItem[]>([]);

  useEffect(() => {
    const sync = () => setItems(getCompareItems());
    sync();
    window.addEventListener("kart-compare-updated", sync);
    return () => window.removeEventListener("kart-compare-updated", sync);
  }, []);

  if (items.length === 0) return null;

  const compareHref = `/compare?ids=${encodeURIComponent(items.map((i) => i.variantId).join(","))}`;

  return (
    <div className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-sm border border-blue-200 bg-white px-4 py-2.5 shadow-xl">
      <div className="flex -space-x-2">
        {items.map((it) => (
          <img
            key={it.variantId}
            src={it.imageUrl}
            alt={it.title}
            className="h-9 w-9 rounded-sm border border-gray-200 bg-white object-contain p-0.5"
          />
        ))}
      </div>

      <Link
        href={compareHref}
        className="flex items-center gap-1.5 rounded-sm bg-kart-blue px-4 py-2 text-xs font-bold uppercase text-white hover:bg-blue-700"
      >
        <Scale className="h-3.5 w-3.5" />
        Compare ({items.length})
      </Link>

      <button
        type="button"
        onClick={() => clearCompareItems()}
        aria-label="Clear compare tray"
        className="rounded-sm p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
