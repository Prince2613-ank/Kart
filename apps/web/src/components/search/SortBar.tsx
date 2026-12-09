"use client";

import type { SearchSort } from "@kart/shared";
import { useRouter, useSearchParams } from "next/navigation";

const SORT_OPTIONS: Array<{ value: SearchSort; label: string }> = [
  { value: "relevance", label: "Relevance" },
  { value: "popularity", label: "Popularity" },
  { value: "price_asc", label: "Price -- Low to High" },
  { value: "price_desc", label: "Price -- High to Low" },
  { value: "newest", label: "Newest First" },
];

export function SortBar({ activeSort }: { activeSort: SearchSort }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function selectSort(sort: SearchSort) {
    const next = new URLSearchParams(searchParams.toString());
    next.set("sort", sort);
    next.set("page", "1");
    router.push(`/search?${next.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-5 border-b border-gray-200 px-4 pt-2 text-sm">
      <span className="pb-2 font-bold text-gray-800">Sort By</span>
      {SORT_OPTIONS.map((opt) => {
        const isActive = activeSort === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => selectSort(opt.value)}
            className={`border-b-2 pb-2 transition ${
              isActive
                ? "border-kart-blue font-bold text-kart-blue"
                : "border-transparent text-gray-700 hover:text-kart-blue"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
