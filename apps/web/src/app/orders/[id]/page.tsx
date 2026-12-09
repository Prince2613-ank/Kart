"use client";

import { CheckCircle2, FileDown, Package, RefreshCw, XCircle } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import {
  cancelOrderApi,
  fetchInvoiceUrlApi,
  fetchOrderDetail,
  type OrderDetailDto,
} from "@/lib/checkoutClient";
import { requestOrderReturnApi } from "@/lib/commerceClient";
import { formatPaiseToInr } from "@/lib/formatPrice";
import type { RootState } from "@/store/store";

const TRACKING_STEPS = [
  { key: "CONFIRMED", label: "Order Confirmed" },
  { key: "PACKED", label: "Packed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

const CANCELLABLE = new Set(["CREATED", "PAYMENT_PENDING", "CONFIRMED", "PACKED"]);

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const { accessToken, hydrated } = useSelector((state: RootState) => state.auth);

  const [data, setData] = useState<OrderDetailDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState("");

  const loadOrder = useCallback(async () => {
    if (!accessToken) return;
    setError(null);
    try {
      const detail = await fetchOrderDetail(accessToken, params.id);
      setData(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load order");
    }
  }, [accessToken, params.id]);

  useEffect(() => {
    if (!hydrated) return;
    if (!accessToken) {
      setError("Please login to view order details.");
      return;
    }
    void loadOrder();
  }, [accessToken, hydrated, loadOrder]);

  useEffect(() => {
    if (!accessToken || !data) return;
    if (data.order.status !== "CONFIRMED" || data.order.invoiceReady) return;

    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      void loadOrder();
      if (attempts >= 8) {
        window.clearInterval(timer);
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [accessToken, data, loadOrder]);

  async function handleDownloadInvoice() {
    if (!accessToken || !data) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetchInvoiceUrlApi(accessToken, data.order.id);
      window.open(res.downloadUrl, "_blank", "noopener,noreferrer");
      setMessage(`Presigned SeaweedFS PDF URL generated (valid ${res.expiresInSeconds}s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invoice download unavailable");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelOrder() {
    if (!accessToken || !data) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await cancelOrderApi(accessToken, data.order.id);
      setData(updated);
      setMessage("Order cancelled and inventory restored.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel order");
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !data) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const updated = (await requestOrderReturnApi(
        accessToken,
        data.order.id,
        returnReason
      )) as OrderDetailDto;
      setData(updated);
      setReturnOpen(false);
      setReturnReason("");
      setMessage("Return request submitted. Seller will review and issue refund.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit return request");
    } finally {
      setBusy(false);
    }
  }

  const activeStepIdx = data ? TRACKING_STEPS.findIndex((s) => s.key === data.order.status) : -1;

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto w-full max-w-4xl flex-1 px-3 py-6 sm:px-4">
        {message && (
          <div className="mb-4 rounded-sm border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-kart-blue">
            {message}
          </div>
        )}

        {error && !data ? (
          <div className="rounded-sm border border-red-200 bg-white p-8 text-center text-sm text-red-600 shadow-sm">
            {error}
          </div>
        ) : !data ? (
          <div className="rounded-sm bg-white p-10 text-center text-sm text-gray-500 shadow-sm">
            Loading order...
          </div>
        ) : (
          <div className="space-y-4">
            {error && (
              <div className="rounded-sm border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
                {error}
              </div>
            )}

            {/* Header Summary */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-gray-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-3">
                {data.order.status === "RETURN_REQUESTED" || data.order.status === "REFUNDED" ? (
                  <div className="mb-3 rounded-sm bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
                    {data.order.status === "REFUNDED"
                      ? "Return approved and refund processed."
                      : "Return requested — awaiting seller verification and refund."}
                  </div>
                ) : null}

                {returnOpen && data.order.status === "DELIVERED" && (
                  <form
                    onSubmit={(e) => void handleRequestReturn(e)}
                    className="mb-4 space-y-2 rounded-sm border border-amber-200 bg-amber-50/40 p-3 text-xs"
                  >
                    <label className="block font-bold text-gray-800">Reason for Return</label>
                    <input
                      required
                      minLength={5}
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      placeholder="e.g. Damaged packaging or wrong color received"
                      className="w-full rounded-sm border border-gray-300 bg-white px-3 py-1.5"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-sm bg-kart-orange px-4 py-1.5 font-bold uppercase text-white"
                    >
                      Submit Return Request
                    </button>
                  </form>
                )}

                {data.order.status === "CANCELLED" ? (
                  <XCircle className="h-8 w-8 text-red-600" />
                ) : data.order.status === "DELIVERED" || data.order.status === "CONFIRMED" ? (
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

              <div className="flex flex-wrap items-center gap-2.5">
                {data.order.status !== "CANCELLED" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownloadInvoice()}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-kart-blue bg-white px-4 py-2 text-xs font-bold uppercase text-kart-blue hover:bg-blue-50 disabled:opacity-60"
                  >
                    <FileDown className="h-4 w-4" />
                    {data.order.invoiceReady ? "Download Invoice (PDF)" : "Check Invoice"}
                  </button>
                )}

                {data.order.status === "DELIVERED" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setReturnOpen((v) => !v)}
                    className="rounded-sm border border-amber-400 px-4 py-2 text-xs font-bold uppercase text-amber-800 hover:bg-amber-50 disabled:opacity-60"
                  >
                    Return / Replace
                  </button>
                )}

                {CANCELLABLE.has(data.order.status) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCancelOrder()}
                    className="rounded-sm border border-red-300 px-4 py-2 text-xs font-bold uppercase text-red-600 hover:bg-red-50 disabled:opacity-60"
                  >
                    Cancel Order
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void loadOrder()}
                  title="Refresh order status"
                  className="rounded-sm border border-gray-300 p-2 text-gray-600 hover:bg-gray-50"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Live Step Progress Bar */}
            <div className="rounded-sm border border-gray-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase text-gray-500">Tracking Timeline</h2>
                <Link
                  href="/orders"
                  className="text-xs font-semibold text-kart-blue hover:underline"
                >
                  ← All Orders
                </Link>
              </div>

              {data.order.status === "RETURN_REQUESTED" || data.order.status === "REFUNDED" ? (
                <div className="mb-3 rounded-sm bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
                  {data.order.status === "REFUNDED"
                    ? "Return approved and refund processed."
                    : "Return requested — awaiting seller verification and refund."}
                </div>
              ) : null}

              {returnOpen && data.order.status === "DELIVERED" && (
                <form
                  onSubmit={(e) => void handleRequestReturn(e)}
                  className="mb-4 space-y-2 rounded-sm border border-amber-200 bg-amber-50/40 p-3 text-xs"
                >
                  <label className="block font-bold text-gray-800">Reason for Return</label>
                  <input
                    required
                    minLength={5}
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    placeholder="e.g. Damaged packaging or wrong color received"
                    className="w-full rounded-sm border border-gray-300 bg-white px-3 py-1.5"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-sm bg-kart-orange px-4 py-1.5 font-bold uppercase text-white"
                  >
                    Submit Return Request
                  </button>
                </form>
              )}

              {data.order.status === "CANCELLED" ? (
                <div className="rounded-sm bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                  This order was cancelled. Reserved inventory has been restored.
                </div>
              ) : data.order.status === "PAYMENT_PENDING" ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  <span>Payment is pending confirmation.</span>
                  {data.payment && (
                    <Link
                      href={`/mock-pay/${data.payment.id}`}
                      className="rounded-sm bg-kart-orange px-4 py-1.5 text-xs font-bold uppercase text-white"
                    >
                      Complete Payment
                    </Link>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                  {TRACKING_STEPS.map((step, idx) => {
                    const completed = activeStepIdx >= idx;
                    return (
                      <div
                        key={step.key}
                        className="flex items-center gap-2 sm:flex-col sm:text-center"
                      >
                        <div
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            completed
                              ? "bg-kart-green text-white"
                              : "border border-gray-300 bg-gray-100 text-gray-500"
                          }`}
                        >
                          {completed ? "✓" : idx + 1}
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            completed ? "text-gray-900" : "text-gray-400"
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Address */}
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

            {/* Items */}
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
                <span>Total Amount</span>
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
