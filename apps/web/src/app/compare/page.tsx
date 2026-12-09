"use client";

import { Scale, ShieldCheck, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import {
  type CompareVariantItem,
  clearCompareItems,
  fetchCompareVariantsApi,
  getCompareItems,
} from "@/lib/commerceClient";
import { formatPaiseToInr } from "@/lib/formatPrice";

function CompareContent() {
  const searchParams = useSearchParams();
  const [items, setItems] = useState<CompareVariantItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const rawIds = searchParams.get("ids");
    const ids = rawIds
      ? rawIds.split(",").filter(Boolean)
      : getCompareItems().map((x) => x.variantId);

    setLoading(true);
    void fetchCompareVariantsApi(ids)
      .then((rows) => setItems(rows))
      .finally(() => setLoading(false));
  }, [searchParams]);

  const specKeys = Array.from(
    new Set(
      items.flatMap((it) =>
        Object.entries(it.specs ?? {}).flatMap(([grp, kv]) =>
          Object.keys(kv).map((k) => `${grp} — ${k}`)
        )
      )
    )
  );

  function readSpec(it: CompareVariantItem, compositeKey: string): string {
    const [grp, key] = compositeKey.split(" — ");
    if (!grp || !key) return "—";
    return it.specs?.[grp]?.[key] ?? "—";
  }

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-6 sm:px-4">
      <div className="rounded-sm border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-5 py-3.5">
          <h1 className="flex items-center gap-2 text-lg font-bold text-gray-900">
            <Scale className="h-5 w-5 text-kart-blue" />
            Compare Products ({items.length})
          </h1>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearCompareItems();
                setItems([]);
              }}
              className="inline-flex items-center gap-1 rounded-sm border border-gray-200 px-3 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear Compare
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-gray-500">Loading comparison...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <Scale className="mx-auto h-10 w-10 text-gray-300" />
            <p className="mt-3 text-base font-semibold text-gray-900">
              No products selected for comparison
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Tick <strong>Compare</strong> on up to 4 product cards to compare prices &amp;
              specifications side by side.
            </p>
            <Link
              href="/search"
              className="mt-4 inline-block rounded-sm bg-kart-blue px-5 py-2 text-xs font-bold uppercase text-white"
            >
              Browse Products
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 align-top">
                  <th className="w-44 p-4 text-xs font-bold uppercase text-gray-500">Product</th>
                  {items.map((item) => (
                    <th key={item.variantId} className="w-56 border-l border-gray-100 p-4">
                      <Link href={`/p/${item.slug}`} className="group block">
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="mx-auto h-32 w-32 object-contain"
                        />
                        <p className="mt-2 line-clamp-2 text-sm font-semibold text-gray-900 group-hover:text-kart-blue">
                          {item.title}
                        </p>
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                <tr>
                  <td className="p-4 font-bold text-gray-600">Price</td>
                  {items.map((item) => (
                    <td key={item.variantId} className="border-l border-gray-100 p-4">
                      <span className="text-base font-bold text-gray-900">
                        {formatPaiseToInr(item.sellingPricePaise)}
                      </span>
                      {item.mrpPaise > item.sellingPricePaise && (
                        <span className="ml-2 text-kart-green font-bold">
                          {item.discountPercent}% off
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-bold text-gray-600">Rating</td>
                  {items.map((item) => (
                    <td key={item.variantId} className="border-l border-gray-100 p-4">
                      <span className="inline-flex items-center gap-0.5 rounded-sm bg-kart-green px-1.5 py-0.5 text-[11px] font-bold text-white">
                        {Number(item.ratingAvg).toFixed(1)}
                        <Star className="h-2.5 w-2.5 fill-current" />
                      </span>
                      <span className="ml-2 text-gray-500">({item.ratingCount})</span>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-bold text-gray-600">Seller &amp; Assured</td>
                  {items.map((item) => (
                    <td key={item.variantId} className="border-l border-gray-100 p-4">
                      <span className="font-semibold text-gray-800">{item.sellerStoreName}</span>
                      {item.isAssured && (
                        <span className="ml-2 inline-flex items-center gap-0.5 text-kart-blue">
                          <ShieldCheck className="h-3.5 w-3.5" /> Assured
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-bold text-gray-600">Availability</td>
                  {items.map((item) => (
                    <td key={item.variantId} className="border-l border-gray-100 p-4 font-semibold">
                      {item.inStock ? (
                        <span className="text-kart-green">In Stock</span>
                      ) : (
                        <span className="text-red-600">Out of Stock</span>
                      )}
                    </td>
                  ))}
                </tr>
                {specKeys.map((specKey) => (
                  <tr key={specKey}>
                    <td className="p-4 font-semibold text-gray-600">{specKey}</td>
                    {items.map((item) => (
                      <td
                        key={item.variantId}
                        className="border-l border-gray-100 p-4 text-gray-800"
                      >
                        {readSpec(item, specKey)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}

export default function ComparePage() {
  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />
      <Suspense fallback={<div className="p-10 text-center text-sm">Loading comparison...</div>}>
        <CompareContent />
      </Suspense>
      <Footer />
    </div>
  );
}
