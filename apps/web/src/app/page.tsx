import type { PagePayload } from "@kart/shared";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import { RecentlyViewedStrip } from "@/components/widgets/RecentlyViewedStrip";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";

const API_URL =
  process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

async function fetchHomePage(): Promise<PagePayload | null> {
  try {
    const res = await fetch(`${API_URL}/api/v1/pages/home`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    return (await res.json()) as PagePayload;
  } catch {
    return null;
  }
}

export default async function HomePage() {
  const page = await fetchHomePage();

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 px-3 py-4 sm:px-4">
        {page ? (
          <>
            <WidgetRenderer widgets={page.widgets} />
            <RecentlyViewedStrip />
          </>
        ) : (
          <div className="rounded-sm border border-amber-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-lg font-bold text-gray-900">Kart API is not reachable</h1>
            <p className="mt-2 text-sm text-gray-600">
              Start the Docker stack (<code>npm run infra:up</code>) and API server (
              <code>npm run dev:api</code>) to load Server-Driven UI widgets from{" "}
              <code>GET /api/v1/pages/home</code>.
            </p>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
