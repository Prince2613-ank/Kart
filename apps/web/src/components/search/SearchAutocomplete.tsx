"use client";

import type { SuggestItem, SuggestResponse } from "@kart/shared";
import { Clock, Search, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { addRecentSearch, getRecentSearches } from "@/lib/commerceClient";
import { formatPaiseToInr } from "@/lib/formatPrice";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";
const TRENDING_QUERIES = [
  "iPhone 16",
  "MacBook Air",
  "Sony XM5",
  "Running Shoes",
  "Washing Machine",
];

export function SearchAutocomplete() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";

  const [query, setQuery] = useState(initialQ);
  const [suggestions, setSuggestions] = useState<SuggestItem[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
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

  function navigateSearch(term: string) {
    const trimmed = term.trim();
    setOpen(false);
    if (trimmed) {
      addRecentSearch(trimmed);
      setQuery(trimmed);
      router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/search");
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    navigateSearch(query);
  }

  const showQuickDiscovery = open && query.trim().length < 2;
  const showSuggestions = open && query.trim().length >= 2 && suggestions.length > 0;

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
            setRecentSearches(getRecentSearches());
            setOpen(true);
          }}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for products, brands and more"
          className="w-full bg-transparent outline-none"
        />
        <button type="submit" aria-label="Search">
          <Search className="h-4 w-4 text-kart-blue" />
        </button>
      </form>

      {showQuickDiscovery && (
        <div className="absolute left-0 right-0 top-full z-50 mt-0.5 rounded-b-sm border border-gray-200 bg-white p-3 text-gray-800 shadow-lg">
          {recentSearches.length > 0 && (
            <div className="mb-3">
              <p className="mb-1.5 text-[11px] font-bold uppercase text-gray-400">
                Recent Searches
              </p>
              <div className="space-y-1">
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => navigateSearch(term)}
                    className="flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-xs text-gray-700 hover:bg-blue-50"
                  >
                    <Clock className="h-3.5 w-3.5 text-gray-400" />
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="mb-1.5 text-[11px] font-bold uppercase text-gray-400">Discover More</p>
          <div className="flex flex-wrap gap-1.5">
            {TRENDING_QUERIES.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => navigateSearch(term)}
                className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700 hover:border-kart-blue hover:text-kart-blue"
              >
                <TrendingUp className="h-3 w-3 text-kart-blue" />
                {term}
              </button>
            ))}
          </div>
        </div>
      )}

      {showSuggestions && (
        <div className="absolute left-0 right-0 top-full z-50 mt-0.5 overflow-hidden rounded-b-sm border border-gray-200 bg-white text-gray-800 shadow-lg">
          {suggestions.map((item) => (
            <Link
              key={item.variantId}
              href={`/p/${item.slug}`}
              onClick={() => {
                addRecentSearch(item.title);
                setOpen(false);
              }}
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
