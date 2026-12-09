"use client";

import { ChevronRight, Package } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import { fetchOrders, type OrderListItemDto } from "@/lib/checkoutClient";
import { formatPaiseToInr } from "@/lib/formatPrice";
import type { RootState } from "@/store/store";

export default function OrdersPage() {
  const { accessToken, hydrated } = useSelector((state: RootState) => state.auth);
  const [orders, setOrders] = useState<OrderListItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    if (!accessToken) {
      setLoading(false);
      return;
    }

    setLoading(true);
    void fetchOrders(accessToken)
      .then(setOrders)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load orders"))
      .finally(() => setLoading(false));
  }, [accessToken, hydrated]);

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-6 sm:px-4">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-xl font-bold text-gray-900">My Orders</h1>
          <Link
            href="/search"
            className="text-xs font-bold uppercase text-kart-blue hover:underline"
          >
            Continue Shopping
          </Link>
        </div>

        {!hydrated || loading ? (
          <div className="rounded-sm bg-white p-10 text-center text-sm text-gray-500 shadow-sm">
            Loading orders...
          </div>
        ) : !accessToken ? (
          <div className="rounded-sm border border-gray-200 bg-white p-10 text-center shadow-sm">
            <p className="text-sm text-gray-700">
              Please click <strong>Login</strong> in the header to view your order history.
            </p>
          </div>
        ) : error ? (
          <div className="rounded-sm border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            {error}
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-sm border border-gray-200 bg-white p-12 text-center shadow-sm">
            <Package className="mx-auto h-10 w-10 text-kart-blue opacity-80" />
            <h2 className="mt-3 text-base font-bold text-gray-900">No orders yet</h2>
            <p className="mt-1 text-xs text-gray-500">
              Your placed orders, delivery status, and tax invoices will appear here.
            </p>
            <Link
              href="/search"
              className="mt-4 inline-block rounded-sm bg-kart-blue px-6 py-2 text-xs font-bold uppercase text-white"
            >
              Start Shopping
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <Link
                key={order.id}
                href={`/orders/${order.id}`}
                className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-gray-200 bg-white p-5 shadow-sm transition hover:shadow-md"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-bold text-gray-900">#{order.orderNumber}</span>
                    <span
                      className={`rounded-sm px-2 py-0.5 text-[11px] font-bold uppercase ${
                        order.status === "CANCELLED"
                          ? "bg-red-100 text-red-700"
                          : order.status === "DELIVERED"
                            ? "bg-green-100 text-kart-green"
                            : "bg-blue-50 text-kart-blue"
                      }`}
                    >
                      {order.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-gray-800">
                    {order.firstItemTitle}
                    {order.itemCount > 1 ? ` + ${order.itemCount - 1} more item(s)` : ""}
                  </p>
                  <p className="text-xs text-gray-500">
                    Ordered on {new Date(order.createdAt).toLocaleDateString("en-IN")}
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-base font-bold text-gray-900">
                      {formatPaiseToInr(order.totalPaise)}
                    </div>
                    {order.invoiceReady && (
                      <div className="text-[11px] font-semibold text-kart-green">Invoice Ready</div>
                    )}
                  </div>
                  <ChevronRight className="h-5 w-5 text-gray-400" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
