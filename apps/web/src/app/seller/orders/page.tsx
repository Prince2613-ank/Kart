"use client";

import type { AdvanceSellerOrderStatusRequest, SellerOrderItemRowDto } from "@kart/shared";
import { ArrowRight, ExternalLink, RefreshCw, Truck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { SellerShell } from "@/components/seller/SellerShell";
import { processSellerReturnApi } from "@/lib/commerceClient";
import { formatPaiseToInr } from "@/lib/formatPrice";
import { advanceSellerOrderStatus, fetchSellerOrders } from "@/lib/sellerClient";
import type { RootState } from "@/store/store";

const NEXT_FULFILLMENT_ACTION: Record<
  string,
  { nextStatus: AdvanceSellerOrderStatusRequest["nextStatus"]; label: string } | undefined
> = {
  CONFIRMED: { nextStatus: "PACKED", label: "Mark Packed" },
  PACKED: { nextStatus: "SHIPPED", label: "Mark Shipped" },
  SHIPPED: { nextStatus: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  OUT_FOR_DELIVERY: { nextStatus: "DELIVERED", label: "Mark Delivered" },
};

export default function SellerOrdersPage() {
  const { accessToken, user } = useSelector((state: RootState) => state.auth);
  const [orders, setOrders] = useState<SellerOrderItemRowDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const list = await fetchSellerOrders(accessToken);
      setOrders(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load seller orders");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !user || (user.role !== "SELLER" && user.role !== "ADMIN")) return;
    void loadOrders();
  }, [accessToken, loadOrders, user]);

  async function handleAdvance(
    orderItemId: string,
    orderNumber: string,
    nextStatus: AdvanceSellerOrderStatusRequest["nextStatus"]
  ) {
    if (!accessToken) return;
    setBusyItemId(orderItemId);
    setError(null);
    setMessage(null);
    try {
      const res = await advanceSellerOrderStatus(accessToken, orderItemId, nextStatus);
      setMessage(
        `Order #${orderNumber} updated to ${res.orderStatus}. Customer timeline reflects this immediately.`
      );
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update fulfillment status");
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleProcessReturn(
    orderItemId: string,
    orderNumber: string,
    action: "APPROVE" | "REJECT"
  ) {
    if (!accessToken) return;
    setBusyItemId(orderItemId);
    setError(null);
    setMessage(null);
    try {
      await processSellerReturnApi(accessToken, orderItemId, action);
      setMessage(
        action === "APPROVE"
          ? `Refund approved for #${orderNumber} & stock restored.`
          : `Return rejected for #${orderNumber}.`
      );
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process return");
    } finally {
      setBusyItemId(null);
    }
  }

  return (
    <SellerShell
      title="Orders & Fulfillment Queue"
      subtitle="Advance confirmed items through PACKED -> SHIPPED -> OUT_FOR_DELIVERY -> DELIVERED"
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

      <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-kart-blue" />
            <h3 className="text-sm font-bold text-gray-900">Seller Line Items ({orders.length})</h3>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="flex items-center gap-1 rounded-sm border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-gray-500">Loading fulfillment queue...</p>
        ) : orders.length === 0 ? (
          <p className="py-8 text-center text-xs text-gray-500">
            No customer orders contain SKUs owned by this seller yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 text-[11px] font-semibold uppercase text-gray-500">
                  <th className="py-2 pr-3">Order #</th>
                  <th className="py-2 pr-3">SKU &amp; Item</th>
                  <th className="py-2 pr-3">Ship To</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Fulfillment Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orders.map((row) => {
                  const action = NEXT_FULFILLMENT_ACTION[row.itemStatus];
                  const addr = row.addressSnapshot ?? {};
                  return (
                    <tr key={row.orderItemId} className="align-middle">
                      <td className="py-3 pr-3 font-mono font-semibold text-gray-900">
                        #{row.orderNumber}
                        <p className="font-sans text-[10px] font-normal text-gray-400">
                          {new Date(row.createdAt).toLocaleString("en-IN")}
                        </p>
                      </td>

                      <td className="py-3 pr-3">
                        <p className="font-semibold text-gray-900">{row.titleSnapshot}</p>
                        <p className="text-[11px] text-gray-500">
                          <code>{row.sku}</code> • Qty: {row.quantity}
                        </p>
                      </td>

                      <td className="py-3 pr-3 text-[11px] text-gray-600">
                        <p className="font-semibold text-gray-800">{addr.fullName ?? "Customer"}</p>
                        <p>
                          {addr.city ?? ""}, {addr.state ?? ""} {addr.pincode ?? ""}
                        </p>
                      </td>

                      <td className="py-3 pr-3 font-semibold text-gray-900">
                        {formatPaiseToInr(row.unitPricePaise * row.quantity)}
                      </td>

                      <td className="py-3 pr-3">
                        <span
                          className={`inline-block rounded-sm px-2 py-0.5 text-[11px] font-bold ${
                            row.itemStatus === "CANCELLED"
                              ? "bg-red-100 text-red-700"
                              : row.itemStatus === "DELIVERED"
                                ? "bg-green-100 text-green-800"
                                : "bg-blue-100 text-kart-blue"
                          }`}
                        >
                          {row.itemStatus}
                        </span>
                      </td>

                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/orders/${row.orderId}`}
                            className="inline-flex items-center gap-1 rounded-sm border border-gray-200 px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
                          >
                            Track <ExternalLink className="h-3 w-3" />
                          </Link>
                          {row.itemStatus === "RETURN_REQUESTED" && (
                            <>
                              <button
                                type="button"
                                disabled={busyItemId === row.orderItemId}
                                onClick={() =>
                                  void handleProcessReturn(
                                    row.orderItemId,
                                    row.orderNumber,
                                    "APPROVE"
                                  )
                                }
                                className="rounded-sm bg-kart-green px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-60"
                              >
                                Approve Refund
                              </button>
                              <button
                                type="button"
                                disabled={busyItemId === row.orderItemId}
                                onClick={() =>
                                  void handleProcessReturn(
                                    row.orderItemId,
                                    row.orderNumber,
                                    "REJECT"
                                  )
                                }
                                className="rounded-sm border border-red-300 px-2.5 py-1 text-[11px] font-bold text-red-600 hover:bg-red-50 disabled:opacity-60"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {action && (
                            <button
                              type="button"
                              disabled={busyItemId === row.orderItemId}
                              onClick={() =>
                                void handleAdvance(
                                  row.orderItemId,
                                  row.orderNumber,
                                  action.nextStatus
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-sm bg-kart-orange px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-600 disabled:opacity-60"
                            >
                              {busyItemId === row.orderItemId ? "Updating..." : action.label}
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </SellerShell>
  );
}
