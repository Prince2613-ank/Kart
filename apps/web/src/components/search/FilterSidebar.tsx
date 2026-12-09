"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

interface FilterSidebarProps {
  brandsFacet: Record<string, number>;
  categoriesFacet: Record<string, number>;
}

const PRICE_RANGES = [
  { label: "Under ₹25,000", min: undefined, max: 25000 },
  { label: "₹25,000 – ₹65,000", min: 25000, max: 65000 },
  { label: "₹65,000 – ₹1,00,000", min: 65000, max: 100000 },
  { label: "Over ₹1,00,000", min: 100000, max: undefined },
];

export function FilterSidebar({ brandsFacet, categoriesFacet }: FilterSidebarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const selectedBrands = searchParams.getAll("brand");
  const selectedCategory = searchParams.get("category") ?? "";
  const selectedRating = searchParams.get("rating") ?? "";
  const selectedDiscount = searchParams.get("minDiscount") ?? "";
  const inStockOnly = searchParams.get("inStock") === "true";
  const isAssured = searchParams.get("assured") === "true";
  const minPrice = searchParams.get("minPrice") ?? "";
  const maxPrice = searchParams.get("maxPrice") ?? "";

  function pushParams(mutate: (params: URLSearchParams) => void) {
    const next = new URLSearchParams(searchParams.toString());
    next.set("page", "1");
    mutate(next);
    router.push(`/search?${next.toString()}`);
  }

  function toggleBrand(brand: string) {
    pushParams((params) => {
      const current = params.getAll("brand");
      params.delete("brand");
      const exists = current.includes(brand);
      const updated = exists ? current.filter((b) => b !== brand) : [...current, brand];
      for (const b of updated) params.append("brand", b);
    });
  }

  function setPriceRange(min?: number, max?: number) {
    pushParams((params) => {
      if (typeof min === "number") params.set("minPrice", String(min));
      else params.delete("minPrice");
      if (typeof max === "number") params.set("maxPrice", String(max));
      else params.delete("maxPrice");
    });
  }

  function clearAll() {
    const q = searchParams.get("q");
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : "/search");
  }

  const hasActiveFilters =
    selectedBrands.length > 0 ||
    Boolean(selectedCategory) ||
    Boolean(selectedRating) ||
    isAssured ||
    Boolean(minPrice) ||
    Boolean(maxPrice);

  const brandEntries = Object.entries(brandsFacet).sort((a, b) => b[1] - a[1]);
  const categoryEntries = Object.entries(categoriesFacet).sort((a, b) => b[1] - a[1]);

  return (
    <aside className="w-full shrink-0 rounded-sm border border-gray-200 bg-white shadow-sm md:w-64">
      <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
        <h2 className="text-base font-bold text-gray-900">Filters</h2>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearAll}
            className="text-xs font-bold uppercase text-kart-blue hover:underline"
          >
            Clear All
          </button>
        )}
      </div>

      {/* Categories */}
      {categoryEntries.length > 0 && (
        <div className="border-b border-gray-100 p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-600">
            Categories
          </h3>
          <div className="space-y-1.5">
            {categoryEntries.map(([slug, count]) => {
              const active = selectedCategory === slug;
              return (
                <button
                  key={slug}
                  type="button"
                  onClick={() =>
                    pushParams((p) => {
                      if (active) p.delete("category");
                      else p.set("category", slug);
                    })
                  }
                  className={`flex w-full items-center justify-between text-left text-sm ${
                    active ? "font-bold text-kart-blue" : "text-gray-700 hover:text-kart-blue"
                  }`}
                >
                  <span className="capitalize">{slug}</span>
                  <span className="text-xs text-gray-400">({count})</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Price */}
      <div className="border-b border-gray-100 p-4">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-600">Price</h3>
        <div className="space-y-1.5">
          {PRICE_RANGES.map((range) => {
            const active =
              (range.min === undefined ? minPrice === "" : minPrice === String(range.min)) &&
              (range.max === undefined ? maxPrice === "" : maxPrice === String(range.max));
            return (
              <button
                key={range.label}
                type="button"
                onClick={() => setPriceRange(range.min, range.max)}
                className={`block w-full text-left text-sm ${
                  active ? "font-bold text-kart-blue" : "text-gray-700 hover:text-kart-blue"
                }`}
              >
                {range.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Brands */}
      {brandEntries.length > 0 && (
        <div className="border-b border-gray-100 p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-600">Brand</h3>
          <div className="space-y-2">
            {brandEntries.map(([brand, count]) => (
              <label key={brand} className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selectedBrands.includes(brand)}
                  onChange={() => toggleBrand(brand)}
                  className="h-3.5 w-3.5 accent-kart-blue"
                />
                <span className="flex-1 text-gray-700">{brand}</span>
                <span className="text-xs text-gray-400">({count})</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Customer Ratings */}
      <div className="border-b border-gray-100 p-4">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-600">
          Customer Ratings
        </h3>
        <div className="space-y-2">
          {["4", "3"].map((r) => (
            <label key={r} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selectedRating === r}
                onChange={() =>
                  pushParams((p) => {
                    if (selectedRating === r) p.delete("rating");
                    else p.set("rating", r);
                  })
                }
                className="h-3.5 w-3.5 accent-kart-blue"
              />
              <span className="text-gray-700">{r}★ &amp; above</span>
            </label>
          ))}
        </div>
      </div>

      {/* Discount */}
      <div className="border-b border-gray-100 p-4">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-600">Discount</h3>
        <div className="space-y-2">
          {["30", "20", "10"].map((pct) => (
            <label key={pct} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selectedDiscount === pct}
                onChange={() =>
                  pushParams((p) => {
                    if (selectedDiscount === pct) p.delete("minDiscount");
                    else p.set("minDiscount", pct);
                  })
                }
                className="h-3.5 w-3.5 accent-kart-blue"
              />
              <span className="text-gray-700">{pct}% or more</span>
            </label>
          ))}
        </div>
      </div>

      {/* Availability & Kart Assured */}
      <div className="space-y-2.5 p-4">
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={() =>
              pushParams((p) => {
                if (inStockOnly) p.delete("inStock");
                else p.set("inStock", "true");
              })
            }
            className="h-3.5 w-3.5 accent-kart-blue"
          />
          <span className="text-gray-700">Exclude Out of Stock</span>
        </label>

        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={isAssured}
            onChange={() =>
              pushParams((p) => {
                if (isAssured) p.delete("assured");
                else p.set("assured", "true");
              })
            }
            className="h-3.5 w-3.5 accent-kart-blue"
          />
          <span className="inline-flex items-center gap-1 font-semibold text-kart-blue">
            <ShieldCheck className="h-4 w-4" />
            Kart Assured
          </span>
        </label>
      </div>
    </aside>
  );
}
