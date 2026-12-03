"use client";

import type { SuggestItem, SuggestResponse } from "@kart/shared";
import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatPaiseToInr } from "@/lib/formatPrice";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

export function SearchAutocomplete() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";

  const [query, setQuery] = useState(initialQ);
  const [suggestions, setSuggestions] = useState<SuggestItem[]>([]);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(initialQ);
  }, [initialQ]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetch(`${API_URL}/api/v1/search/suggest?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) return;
          const json = (await res.json()) as SuggestResponse;
          setSuggestions(json.suggestions);
          setOpen(true);
        })
        .catch(() => {
          // Ignore aborted requests
        });
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setOpen(false);
    const trimmed = query.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <div ref={containerRef} className="relative flex-1">
      <form
        onSubmit={handleSubmit}
        className="flex items-center rounded-sm bg-white px-3 py-1.5 text-sm text-gray-800 shadow-sm"
      >
        <input
          type="text"
          value={query}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for products, brands and more"
          className="w-full bg-transparent outline-none"
        />
        <button type="submit" aria-label="Search">
          <Search className="h-4 w-4 text-kart-blue" />
        </button>
      </form>

      {open && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-0.5 overflow-hidden rounded-b-sm border border-gray-200 bg-white text-gray-800 shadow-lg">
          {suggestions.map((item) => (
            <Link
              key={item.variantId}
              href={`/p/${item.slug}`}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 border-b border-gray-100 px-3 py-2 text-sm last:border-b-0 hover:bg-blue-50"
            >
              <img
                src={item.imageUrl}
                alt={item.title}
                className="h-9 w-9 shrink-0 rounded-sm object-contain"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-gray-900">{item.title}</div>
                <div className="text-xs text-gray-500">
                  in <span className="capitalize text-kart-blue">{item.categorySlug}</span>
                </div>
              </div>
              <span className="shrink-0 text-xs font-bold text-gray-900">
                {formatPaiseToInr(item.sellingPricePaise)}
              </span>
            </Link>
          ))}
          <button
            type="button"
            onClick={handleSubmit}
            className="w-full bg-gray-50 px-3 py-2 text-left text-xs font-semibold text-kart-blue hover:bg-gray-100"
          >
            See all results for &ldquo;{query.trim()}&rdquo; →
          </button>
        </div>
      )}
    </div>
  );
}
