"use client";

import type {
  CreateOAuthClientResponse,
  OAuthClientDto,
  OAuthScope,
  SellerClickHouseAnalytics,
  SellerDashboardResponse,
} from "@kart/shared";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Boxes,
  ClipboardCheck,
  IndianRupee,
  KeyRound,
  Package,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { SellerShell } from "@/components/seller/SellerShell";
import { createOAuthClientApi, fetchOAuthClients, revokeOAuthClientApi } from "@/lib/authClient";
import { formatPaiseToInr } from "@/lib/formatPrice";
import {
  fetchSellerAnalytics,
  fetchSellerDashboard,
  updateSellerVariant,
} from "@/lib/sellerClient";
import type { RootState } from "@/store/store";

export default function SellerOverviewPage() {
  const { accessToken, user } = useSelector((state: RootState) => state.auth);
  const [data, setData] = useState<SellerDashboardResponse | null>(null);
  const [analytics, setAnalytics] = useState<SellerClickHouseAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [oauthClients, setOauthClients] = useState<OAuthClientDto[]>([]);
  const [clientName, setClientName] = useState("Warehouse ERP Integration");
  const [selectedScopes, setSelectedScopes] = useState<OAuthScope[]>([
    "orders:read",
    "orders:fulfill",
    "catalog:write",
  ]);
  const [newCreds, setNewCreds] = useState<CreateOAuthClientResponse | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!accessToken) return;
    try {
      const [res, stats, clients] = await Promise.all([
        fetchSellerDashboard(accessToken),
        fetchSellerAnalytics(accessToken).catch(() => null),
        fetchOAuthClients(accessToken),
      ]);
      setData(res);
      setAnalytics(stats);
      setOauthClients(clients);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load seller overview");
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !user || (user.role !== "SELLER" && user.role !== "ADMIN")) return;
    void loadDashboard();
  }, [accessToken, loadDashboard, user]);

  async function handleQuickRestock(variantId: string, currentQty: number, sku: string) {
    if (!accessToken) return;
    setBusyId(variantId);
    setError(null);
    setMessage(null);
    try {
      await updateSellerVariant(accessToken, variantId, { availableQty: currentQty + 10 });
      setMessage(`Added +10 units to ${sku}. Valkey cache cleared & Meilisearch sync queued.`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Quick restock failed");
    } finally {
      setBusyId(null);
    }
  }

  function toggleScope(scope: OAuthScope) {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  }

  async function handleCreateOAuthClient(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || selectedScopes.length === 0) return;
    setError(null);
    try {
      const created = await createOAuthClientApi(accessToken, clientName, selectedScopes);
      setNewCreds(created);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create OAuth client");
    }
  }

  async function handleRevokeOAuthClient(id: string) {
    if (!accessToken) return;
    try {
      await revokeOAuthClientApi(accessToken, id);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke OAuth client");
    }
  }

  return (
    <SellerShell
      title={data ? `${data.seller.storeName} — Store Overview` : "Store Overview"}
      subtitle={
        data
          ? `Warehouse Pincode: ${data.seller.warehousePincode} • GSTIN: ${data.seller.gstin ?? "N/A"} • Rating ${data.seller.ratingAvg}★`
          : "Monitor inventory alerts, catalog health, and fulfillment queue"
      }
    >
      {message && (
        <div className="rounded-sm border border-green-200 bg-green-50 px-4 py-2.5 text-xs font-semibold text-green-800">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-sm border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {!data ? (
        <div className="rounded-sm bg-white p-8 text-center text-sm text-gray-500 shadow-xs">
          Loading seller metrics...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-gray-500">
                <span>Active SKUs</span>
                <Boxes className="h-4 w-4 text-kart-blue" />
              </div>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                {data.stats.activeVariants}{" "}
                <span className="text-xs font-normal text-gray-500">
                  / {data.stats.totalVariants} total
                </span>
              </p>
            </div>

            <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-gray-500">
                <span>Low Stock Alerts (&le;5)</span>
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-amber-700">{data.stats.lowStockCount}</p>
            </div>

            <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-gray-500">
                <span>Active Orders to Fulfill</span>
                <ClipboardCheck className="h-4 w-4 text-kart-blue" />
              </div>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                {data.stats.pendingFulfillmentOrders}
              </p>
            </div>

            <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-gray-500">
                <span>Confirmed Gross Revenue</span>
                <IndianRupee className="h-4 w-4 text-kart-green" />
              </div>
              <p className="mt-2 text-2xl font-bold text-kart-green">
                {formatPaiseToInr(data.stats.totalRevenuePaise)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900">Low Stock SKUs</h3>
                <Link
                  href="/seller/products"
                  className="flex items-center gap-1 text-xs font-semibold text-kart-blue hover:underline"
                >
                  Manage Catalog <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {data.lowStockVariants.length === 0 ? (
                <p className="py-6 text-center text-xs text-gray-500">
                  All active SKUs have healthy inventory (&gt; 5 units).
                </p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {data.lowStockVariants.map((variant) => (
                    <div
                      key={variant.variantId}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-gray-900">
                          {variant.title}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          SKU: <code>{variant.sku}</code> • Stock:{" "}
                          <span className="font-bold text-red-600">{variant.availableQty}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === variant.variantId}
                        onClick={() =>
                          void handleQuickRestock(
                            variant.variantId,
                            variant.availableQty,
                            variant.sku
                          )
                        }
                        className="shrink-0 rounded-sm bg-kart-blue px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                      >
                        {busyId === variant.variantId ? "Saving..." : "+10 Stock"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs">
              <h3 className="mb-3 text-sm font-bold text-gray-900">
                Seller Pipeline Quick Actions
              </h3>
              <div className="space-y-2.5 text-xs">
                <Link
                  href="/seller/products"
                  className="flex items-center justify-between rounded-sm border border-gray-200 p-3 hover:border-kart-blue hover:bg-blue-50/40"
                >
                  <div className="flex items-center gap-2.5">
                    <Boxes className="h-5 w-5 text-kart-blue" />
                    <div>
                      <p className="font-bold text-gray-900">Add New Product &amp; Upload Media</p>
                      <p className="text-gray-500">
                        Direct SeaweedFS presigned PUT + automatic imgproxy WebP &amp; Meilisearch
                        sync
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-gray-400" />
                </Link>

                <Link
                  href="/seller/orders"
                  className="flex items-center justify-between rounded-sm border border-gray-200 p-3 hover:border-kart-blue hover:bg-blue-50/40"
                >
                  <div className="flex items-center gap-2.5">
                    <Package className="h-5 w-5 text-kart-orange" />
                    <div>
                      <p className="font-bold text-gray-900">Pack &amp; Ship Customer Orders</p>
                      <p className="text-gray-500">
                        Advance fulfillment status directly onto live customer tracking timelines
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-gray-400" />
                </Link>
              </div>
            </div>
          </div>

          {/* ClickHouse OLAP Real-Time Storefront Telemetry */}
          {analytics && (
            <div className="mt-4 rounded-sm border border-gray-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
                  <BarChart3 className="h-4 w-4 text-kart-blue" />
                  ClickHouse OLAP Real-Time Storefront Analytics
                </h3>
                <span className="rounded-sm bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-kart-blue">
                  MergeTree Columnar Stream
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-sm border border-gray-100 bg-gray-50 p-3">
                  <p className="text-[11px] font-medium text-gray-500">Product Views</p>
                  <p className="mt-1 text-lg font-bold text-gray-900">
                    {analytics.totalProductViews}
                  </p>
                </div>
                <div className="rounded-sm border border-gray-100 bg-gray-50 p-3">
                  <p className="text-[11px] font-medium text-gray-500">Marketplace Searches</p>
                  <p className="mt-1 text-lg font-bold text-gray-900">
                    {analytics.totalSearchQueries}
                  </p>
                </div>
                <div className="rounded-sm border border-gray-100 bg-gray-50 p-3">
                  <p className="text-[11px] font-medium text-gray-500">Confirmed Units</p>
                  <p className="mt-1 text-lg font-bold text-gray-900">{analytics.confirmedUnits}</p>
                </div>
                <div className="rounded-sm border border-gray-100 bg-gray-50 p-3">
                  <p className="text-[11px] font-medium text-gray-500">ClickHouse Settled GMV</p>
                  <p className="mt-1 text-lg font-bold text-kart-green">
                    {formatPaiseToInr(analytics.confirmedOrdersGmvPaise)}
                  </p>
                </div>
              </div>
              {analytics.topSearchTerms.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-gray-600">Top Searches:</span>
                  {analytics.topSearchTerms.map((term) => (
                    <span
                      key={term.query}
                      className="rounded-sm border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] font-medium text-gray-700"
                    >
                      {term.query} ({term.hits})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Seller Developer OAuth 2.0 Client Credentials */}
          <div className="mt-4 rounded-sm border border-gray-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
                <KeyRound className="h-4 w-4 text-kart-blue" />
                Marketplace OAuth 2.0 API Credentials (<code>client_credentials</code>)
              </h3>
              <span className="text-[11px] text-gray-500">
                Exchange via <code>POST /api/v1/oauth/token</code> for scoped RS256 access tokens
              </span>
            </div>

            {newCreds && (
              <div className="mb-4 rounded-sm border border-green-300 bg-green-50 p-3 text-xs">
                <p className="font-bold text-green-900">
                  Save your Client Secret now (shown only once):
                </p>
                <p className="mt-1 font-mono text-[11px] text-green-900">
                  client_id: <strong>{newCreds.clientId}</strong> • client_secret:{" "}
                  <strong>{newCreds.clientSecret}</strong>
                </p>
              </div>
            )}

            <form
              onSubmit={(e) => void handleCreateOAuthClient(e)}
              className="mb-4 flex flex-wrap items-center gap-3 rounded-sm border border-gray-200 bg-gray-50 p-3 text-xs"
            >
              <input
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Integration name"
                className="min-w-[200px] flex-1 rounded-sm border border-gray-300 bg-white px-2.5 py-1.5"
              />
              {(["catalog:write", "orders:read", "orders:fulfill"] as OAuthScope[]).map((scope) => (
                <label key={scope} className="flex items-center gap-1 font-medium text-gray-700">
                  <input
                    type="checkbox"
                    checked={selectedScopes.includes(scope)}
                    onChange={() => toggleScope(scope)}
                  />
                  <code>{scope}</code>
                </label>
              ))}
              <button
                type="submit"
                className="rounded-sm bg-kart-blue px-3.5 py-1.5 font-bold text-white hover:bg-blue-700"
              >
                + Generate Keypair
              </button>
            </form>

            <div className="space-y-2">
              {oauthClients.map((client) => (
                <div
                  key={client.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-gray-200 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-gray-900">
                      {client.name}{" "}
                      {!client.isActive && (
                        <span className="rounded-sm bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                          REVOKED
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-[11px] text-gray-500">
                      {client.clientId} • scopes: {client.scopes.join(", ")}
                    </p>
                  </div>
                  {client.isActive && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeOAuthClient(client.id)}
                      className="text-[11px] font-bold text-red-600 hover:underline"
                    >
                      Revoke Secret
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </SellerShell>
  );
}
