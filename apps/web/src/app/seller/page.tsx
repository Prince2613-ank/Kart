"use client";

import type { SellerDashboardResponse } from "@kart/shared";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  ClipboardCheck,
  IndianRupee,
  Package,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { SellerShell } from "@/components/seller/SellerShell";
import { formatPaiseToInr } from "@/lib/formatPrice";
import { fetchSellerDashboard, updateSellerVariant } from "@/lib/sellerClient";
import type { RootState } from "@/store/store";

export default function SellerOverviewPage() {
  const { accessToken, user } = useSelector((state: RootState) => state.auth);
  const [data, setData] = useState<SellerDashboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await fetchSellerDashboard(accessToken);
      setData(res);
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
        </>
      )}
    </SellerShell>
  );
}
