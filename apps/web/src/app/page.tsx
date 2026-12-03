import type { HealthResponse } from "@kart/shared";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";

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
      <StorefrontHeader />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <div className="rounded-sm border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4">
            <div>
              <h1 className="text-xl font-semibold text-gray-900">
                Phase 1: Database Schema, Seed Data & OTP Auth
              </h1>
              <p className="mt-1 text-sm text-gray-600">
                Click <strong>Login</strong> in the header to test passwordless OTP via BullMQ +
                Mailpit, JWT + HttpOnly refresh token rotation, and RBAC.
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
            <strong>Mailpit Local Inbox:</strong> Open{" "}
            <a
              href="http://localhost:8025"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-kart-blue underline"
            >
              http://localhost:8025
            </a>{" "}
            to read OTP emails (make sure <code>npm run dev:worker</code> is running).
          </div>
        </div>
      </main>
    </div>
  );
}
