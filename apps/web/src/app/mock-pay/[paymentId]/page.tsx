"use client";

import type { MockPaymentInfo } from "@kart/shared";
import { AlertTriangle, CheckCircle2, Lock, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { fetchMockPayment, simulateMockPayment } from "@/lib/checkoutClient";
import { formatPaiseToInr } from "@/lib/formatPrice";

export default function MockPayPage() {
  const params = useParams<{ paymentId: string }>();
  const router = useRouter();
  const paymentId = params.paymentId;

  const [info, setInfo] = useState<MockPaymentInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [logMessage, setLogMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadInfo = useCallback(async () => {
    try {
      const data = await fetchMockPayment(paymentId);
      setInfo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment session not found");
    }
  }, [paymentId]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  async function handleSimulate(outcome: "SUCCESS" | "FAILED") {
    setBusy(true);
    setError(null);
    try {
      const res = await simulateMockPayment(paymentId, outcome);
      setLogMessage(
        `Webhook delivered (${outcome}) -> Order=${res.orderStatus}, Payment=${res.paymentStatus}, IdempotentReplay=${String(res.idempotent)}`
      );
      await loadInfo();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-kart-bg p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-sm border border-gray-200 bg-white shadow-lg">
        <div className="flex items-center justify-between bg-kart-blue px-6 py-4 text-white">
          <div>
            <h1 className="text-lg font-bold">Kart Mock Payment Gateway</h1>
            <p className="text-xs text-blue-100">
              Free Local HMAC-SHA256 Webhook Simulator ($0 Sandbox)
            </p>
          </div>
          <Lock className="h-5 w-5 text-kart-yellow" />
        </div>

        <div className="space-y-5 p-6">
          {error && (
            <div className="rounded-sm border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {!info ? (
            <p className="text-sm text-gray-500">Loading payment session...</p>
          ) : (
            <>
              <div className="rounded-sm bg-gray-50 p-4 text-sm">
                <div className="flex justify-between py-1">
                  <span className="text-gray-500">Order Number</span>
                  <span className="font-bold text-gray-900">{info.orderNumber}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-gray-500">Gateway Mode</span>
                  <span className="font-semibold text-gray-800">{info.gateway}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-gray-500">Current Status</span>
                  <span className="font-bold text-kart-blue">
                    {info.status} (Order: {info.orderStatus})
                  </span>
                </div>
                <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-base font-bold">
                  <span>Amount Payable</span>
                  <span>{formatPaiseToInr(info.amountPaise)}</span>
                </div>
              </div>

              {logMessage && (
                <div className="rounded-sm border border-blue-200 bg-blue-50 p-3 text-xs text-kart-blue">
                  {logMessage}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimulate("SUCCESS")}
                  className="flex w-full items-center justify-center gap-2 rounded-sm bg-kart-green py-3 text-sm font-bold text-white hover:opacity-95 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Simulate Payment Success (HMAC Webhook)
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSimulate("FAILED")}
                  className="flex w-full items-center justify-center gap-2 rounded-sm bg-red-600 py-2.5 text-sm font-bold text-white hover:opacity-95 disabled:opacity-60"
                >
                  <AlertTriangle className="h-4 w-4" />
                  Simulate Payment Failure (Release Stock)
                </button>

                {info.status !== "PENDING" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSimulate("SUCCESS")}
                    className="flex w-full items-center justify-center gap-2 rounded-sm border border-gray-300 py-2.5 text-xs font-bold text-gray-800 hover:bg-gray-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Test Duplicate Webhook (Idempotency Check)
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-gray-100 pt-4 text-xs">
                <Link href="/" className="text-gray-500 hover:underline">
                  ← Back to Home
                </Link>
                <button
                  type="button"
                  onClick={() => router.push(`/orders/${info.orderId}`)}
                  className="font-bold text-kart-blue hover:underline"
                >
                  View Order Details →
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
