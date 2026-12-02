import type { HealthResponse } from "@kart/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

async function fetchApiHealth(): Promise<HealthResponse | null> {
  try {
    const res = await fetch(`${API_URL}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    return (await res.json()) as HealthResponse;
  } catch {
    return null;
  }
}

export default async function HomePage() {
  const health = await fetchApiHealth();

  const deps = [
    { name: "PostgreSQL 16 (ACID DB)", key: "postgres" as const },
    { name: "Valkey 8 (Cache & Locks)", key: "valkey" as const },
    { name: "Meilisearch (Search & Facets)", key: "meilisearch" as const },
    { name: "SeaweedFS (S3 Object Storage)", key: "s3" as const },
  ];

  return (
    <div className="min-h-screen bg-kart-bg">
      {/* Flipkart-style Sticky Blue Header */}
      <header className="sticky top-0 z-50 bg-kart-blue text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-2.5">
          <div className="flex flex-col leading-none">
            <span className="text-xl font-bold italic tracking-tight">Kart</span>
            <span className="text-[11px] italic text-gray-100">
              Explore <span className="font-semibold text-kart-yellow">Plus</span>
            </span>
          </div>

          <div className="flex flex-1 items-center rounded-sm bg-white px-3 py-1.5 text-sm text-gray-800 shadow-sm">
            <input
              type="text"
              readOnly
              placeholder="Search for products, brands and more (Phase 3)"
              className="w-full bg-transparent outline-none"
            />
          </div>

          <button
            type="button"
            className="rounded-sm bg-white px-7 py-1 text-sm font-semibold text-kart-blue"
          >
            Login
          </button>
          <span className="hidden text-sm font-semibold md:inline">Become a Seller</span>
          <span className="text-sm font-semibold">Cart (0)</span>
        </div>
      </header>

      {/* Phase 0 Foundation & Health Status */}
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="rounded-sm border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4">
            <div>
              <h1 className="text-xl font-semibold text-gray-900">
                Phase 0: Engineering Foundation Ready
              </h1>
              <p className="mt-1 text-sm text-gray-600">
                100% Free Open-Source Monorepo (Next.js SSR + Fastify + BullMQ + Docker Stack)
              </p>
            </div>
            <span
              className={`rounded-sm px-3 py-1 text-xs font-bold uppercase ${
                health?.status === "ok"
                  ? "bg-green-100 text-kart-green"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {health ? `API: ${health.status}` : "API Offline (Run npm run dev:api)"}
            </span>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {deps.map((dep) => {
              const info = health?.dependencies[dep.key];
              const isUp = info?.status === "up";
              return (
                <div
                  key={dep.key}
                  className="flex items-center justify-between rounded-sm border border-gray-200 p-4"
                >
                  <div>
                    <div className="text-sm font-semibold text-gray-800">{dep.name}</div>
                    <div className="mt-1 text-xs text-gray-500">
                      {info
                        ? isUp
                          ? `Connected (${info.latencyMs ?? 0}ms)`
                          : `Down: ${info.error ?? "Check Docker"}`
                        : "Waiting for API connection..."}
                    </div>
                  </div>
                  <span
                    className={`h-3 w-3 rounded-full ${isUp ? "bg-kart-green" : "bg-red-500"}`}
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-6 rounded-sm bg-kart-bg p-4 text-xs text-gray-700">
            <strong>Next Step:</strong> Check <code>PROGRESS.md</code> at the repo root. Run{" "}
            <code>npm run infra:up</code> to start PostgreSQL, Valkey, Meilisearch, SeaweedFS, and
            Mailpit, then move to <strong>Phase 1 (Database Schema & OTP Auth)</strong>.
          </div>
        </div>
      </main>
    </div>
  );
}
