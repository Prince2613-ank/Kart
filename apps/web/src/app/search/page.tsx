import type { SearchResponse, SearchSort } from "@kart/shared";
import Link from "next/link";
import { Suspense } from "react";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import { FilterSidebar } from "@/components/search/FilterSidebar";
import { SortBar } from "@/components/search/SortBar";
import { ProductTile } from "@/components/widgets/ProductTile";

const API_URL =
  process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

type RawSearchParams = Record<string, string | string[] | undefined>;

function buildApiQueryString(searchParams: RawSearchParams): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === "string" && value.length > 0) {
      params.set(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (item.length > 0) params.append(key, item);
      }
    }
  }
  return params.toString();
}

async function fetchSearchResults(queryString: string): Promise<SearchResponse | null> {
  try {
    const res = await fetch(`${API_URL}/api/v1/search?${queryString}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    return (await res.json()) as SearchResponse;
  } catch {
    return null;
  }
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const resolved = await searchParams;
  const qs = buildApiQueryString(resolved);
  const data = await fetchSearchResults(qs);

  const activeSort =
    typeof resolved.sort === "string" ? (resolved.sort as SearchSort) : "relevance";

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-3 px-3 py-4 sm:px-4 md:flex-row">
        <Suspense fallback={null}>
          <FilterSidebar
            brandsFacet={data?.facets.brands ?? {}}
            categoriesFacet={data?.facets.categories ?? {}}
          />
        </Suspense>

        <section className="flex-1 rounded-sm border border-gray-200 bg-white shadow-sm">
          {!data ? (
            <div className="p-10 text-center">
              <h1 className="text-lg font-bold text-gray-900">Search service unavailable</h1>
              <p className="mt-2 text-sm text-gray-600">
                Make sure Meilisearch and `@kart/api` are running, then run{" "}
                <code>npm run search:reindex --workspace=@kart/api</code>.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
                <h1 className="text-sm font-medium text-gray-800">
                  Showing{" "}
                  <strong>
                    {data.totalHits === 0 ? 0 : 1} – {data.hits.length}
                  </strong>{" "}
                  of <strong>{data.totalHits}</strong> results
                  {data.query ? (
                    <>
                      {" "}
                      for &ldquo;<strong>{data.query}</strong>&rdquo;
                    </>
                  ) : null}
                </h1>
                <span className="rounded-sm bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
                  Meilisearch {data.processingTimeMs}ms
                </span>
              </div>

              <Suspense fallback={null}>
                <SortBar activeSort={activeSort} />
              </Suspense>

              {data.hits.length === 0 ? (
                <div className="p-12 text-center">
                  <p className="text-base font-semibold text-gray-800">Sorry, no results found!</p>
                  <p className="mt-1 text-sm text-gray-500">
                    Try clearing filters or searching for another keyword like iPhone, Samsung,
                    Laptop, or Sony.
                  </p>
                  <Link
                    href="/search"
                    className="mt-4 inline-block rounded-sm bg-kart-blue px-5 py-2 text-xs font-bold uppercase text-white"
                  >
                    View All Products
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
                  {data.hits.map((product) => (
                    <ProductTile key={product.variantId} product={product} />
                  ))}
                </div>
              )}

              {data.totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 border-t border-gray-200 py-4">
                  {Array.from({ length: data.totalPages }, (_, i) => i + 1).map((pageNum) => {
                    const params = new URLSearchParams(qs);
                    params.set("page", String(pageNum));
                    const active = pageNum === data.page;
                    return (
                      <Link
                        key={pageNum}
                        href={`/search?${params.toString()}`}
                        className={`rounded-full px-3 py-1 text-sm font-semibold ${
                          active ? "bg-kart-blue text-white" : "text-gray-700 hover:bg-gray-100"
                        }`}
                      >
                        {pageNum}
                      </Link>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
