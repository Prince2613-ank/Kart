"use client";

import { CheckCircle2, Package } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import { fetchOrderDetail, type OrderDetailDto } from "@/lib/checkoutClient";
import { formatPaiseToInr } from "@/lib/formatPrice";
import type { RootState } from "@/store/store";

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const { accessToken, hydrated } = useSelector((state: RootState) => state.auth);
  const [data, setData] = useState<OrderDetailDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    if (!accessToken) {
      setError("Please login to view order details.");
      return;
    }

    void fetchOrderDetail(accessToken, params.id)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load order"));
  }, [accessToken, hydrated, params.id]);

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto w-full max-w-4xl flex-1 px-3 py-6 sm:px-4">
        {error ? (
          <div className="rounded-sm border border-red-200 bg-white p-8 text-center text-sm text-red-600 shadow-sm">
            {error}
          </div>
        ) : !data ? (
          <div className="rounded-sm bg-white p-10 text-center text-sm text-gray-500 shadow-sm">
            Loading order...
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-gray-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-3">
                {data.order.status === "CONFIRMED" ? (
                  <CheckCircle2 className="h-8 w-8 text-kart-green" />
                ) : (
                  <Package className="h-8 w-8 text-kart-blue" />
                )}
                <div>
                  <h1 className="text-lg font-bold text-gray-900">
                    Order #{data.order.orderNumber}
                  </h1>
                  <p className="text-xs text-gray-500">
                    Status: <strong className="text-kart-blue">{data.order.status}</strong> •
                    Payment: <strong>{data.payment?.status ?? "N/A"}</strong> (
                    {data.payment?.gateway})
                  </p>
                </div>
              </div>
              <Link
                href="/"
                className="rounded-sm bg-kart-blue px-5 py-2 text-xs font-bold uppercase text-white"
              >
                Continue Shopping
              </Link>
            </div>

            <div className="rounded-sm border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="mb-3 text-sm font-bold uppercase text-gray-500">Delivery Address</h2>
              <p className="text-sm font-bold text-gray-900">
                {data.order.addressSnapshot.fullName} ({data.order.addressSnapshot.phone})
              </p>
              <p className="mt-1 text-xs text-gray-700">
                {data.order.addressSnapshot.line1}, {data.order.addressSnapshot.city},{" "}
                {data.order.addressSnapshot.state} - {data.order.addressSnapshot.pincode}
              </p>
            </div>

            <div className="rounded-sm border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="mb-3 text-sm font-bold uppercase text-gray-500">Items</h2>
              <div className="divide-y divide-gray-100">
                {data.items.map((item) => (
                  <div key={item.id} className="flex justify-between py-2.5 text-sm">
                    <span>
                      {item.titleSnapshot} × {item.quantity}
                    </span>
                    <span className="font-bold">
                      {formatPaiseToInr(item.unitPricePaise * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex justify-between border-t border-gray-200 pt-3 text-base font-bold">
                <span>Total Paid</span>
                <span>{formatPaiseToInr(data.order.totalPaise)}</span>
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
