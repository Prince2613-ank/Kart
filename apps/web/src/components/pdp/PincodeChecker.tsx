"use client";

import type { PincodeServiceabilityResponse } from "@kart/shared";
import { MapPin } from "lucide-react";
import { useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

export function PincodeChecker({ variantId }: { variantId: string }) {
  const [pincode, setPincode] = useState("560001");
  const [result, setResult] = useState<PincodeServiceabilityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleCheck(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_URL}/api/v1/serviceability?pincode=${encodeURIComponent(pincode)}&variantId=${encodeURIComponent(variantId)}`
      );
      const data = (await res.json()) as PincodeServiceabilityResponse & {
        error?: { message?: string };
      };
      if (!res.ok) {
        setError(data?.error?.message ?? "Enter a valid 6-digit pincode");
        setResult(null);
      } else {
        setResult(data);
      }
    } catch {
      setError("Failed to check pincode");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="border-t border-gray-100 pt-4">
      <div className="flex flex-wrap items-start gap-3">
        <span className="mt-1.5 w-24 shrink-0 text-xs font-semibold text-gray-500">Delivery</span>
        <div className="flex-1">
          <form
            onSubmit={handleCheck}
            className="flex max-w-xs items-center border-b-2 border-kart-blue pb-1"
          >
            <MapPin className="mr-1.5 h-4 w-4 text-kart-blue" />
            <input
              type="text"
              maxLength={6}
              value={pincode}
              onChange={(e) => setPincode(e.target.value)}
              placeholder="Enter Delivery Pincode"
              className="w-full bg-transparent text-sm outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="text-xs font-bold text-kart-blue hover:underline disabled:opacity-60"
            >
              {loading ? "Checking..." : "Check"}
            </button>
          </form>

          {error && <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}

          {result && (
            <div className="mt-2 text-xs">
              {result.serviceable ? (
                <div className="space-y-0.5 text-gray-800">
                  <p className="font-bold text-gray-900">
                    {result.estimatedDateText}{" "}
                    <span className="font-normal text-kart-green">| Free</span>
                  </p>
                  <p className="text-gray-600">
                    {result.message} •{" "}
                    {result.codAvailable ? "Cash on Delivery available" : "Prepaid only"}
                  </p>
                </div>
              ) : (
                <p className="font-semibold text-red-600">{result.message}</p>
              )}
            </div>
          )}

          <p className="mt-1 text-[11px] text-gray-400">
            Try seeded pincodes: 560001 (Bengaluru), 400001 (Mumbai), 194101 (Prepaid-only), 999999
          </p>
        </div>
      </div>
    </div>
  );
}
