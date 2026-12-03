"use client";

import type { AuthSessionResponse } from "@kart/shared";
import { X } from "lucide-react";
import { useState } from "react";
import { sendOtp, verifyOtp } from "@/lib/authClient";

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (session: AuthSessionResponse) => void;
}

export function LoginModal({ open, onClose, onSuccess }: LoginModalProps) {
  const [step, setStep] = useState<"EMAIL" | "OTP">("EMAIL");
  const [email, setEmail] = useState("customer@kart.local");
  const [name, setName] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!open) return null;

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await sendOtp(email);
      setInfo(`${res.message}. Check Mailpit at http://localhost:8025`);
      setStep("OTP");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send OTP");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const session = await verifyOtp(email, otp, name);
      onSuccess(session);
      setStep("EMAIL");
      setOtp("");
      setInfo(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to verify OTP");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="relative flex w-full max-w-2xl overflow-hidden rounded-sm bg-white shadow-xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close login modal"
          className="absolute right-3 top-3 text-gray-500 hover:text-gray-800"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Left Flipkart Blue Panel */}
        <div className="hidden w-2/5 flex-col justify-between bg-kart-blue p-8 text-white sm:flex">
          <div>
            <h2 className="text-2xl font-bold">Login</h2>
            <p className="mt-3 text-sm leading-relaxed text-blue-100">
              Get access to your Orders, Wishlist and Recommendations
            </p>
          </div>
          <div className="rounded-sm bg-blue-700/50 p-3 text-xs text-blue-100">
            Seeded test emails:
            <br />• <code>customer@kart.local</code>
            <br />• <code>seller@kart.local</code>
            <br />• <code>admin@kart.local</code>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="flex-1 p-8">
          {step === "EMAIL" ? (
            <form onSubmit={handleSendOtp} className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-gray-600">
                  Enter Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full border-b-2 border-gray-300 py-2 text-sm outline-none focus:border-kart-blue"
                />
              </div>

              {error && <p className="text-xs font-medium text-red-600">{error}</p>}

              <p className="text-[11px] text-gray-500">
                By continuing, you agree to Kart&apos;s Terms of Use and Privacy Policy.
              </p>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-sm bg-kart-orange py-3 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                {loading ? "Sending OTP..." : "Request OTP"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="text-xs text-gray-600">
                Please enter the 6-digit OTP sent to <strong>{email}</strong>{" "}
                <button
                  type="button"
                  onClick={() => {
                    setStep("EMAIL");
                    setError(null);
                  }}
                  className="ml-1 font-semibold text-kart-blue hover:underline"
                >
                  Change
                </button>
              </div>

              {info && (
                <div className="rounded-sm bg-blue-50 p-2.5 text-xs text-kart-blue">{info}</div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-600">6-Digit OTP</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  pattern="\d{6}"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="123456"
                  className="mt-1 w-full border-b-2 border-gray-300 py-2 text-base tracking-[0.3em] outline-none focus:border-kart-blue"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600">
                  Name (optional for new accounts)
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your Name"
                  className="mt-1 w-full border-b border-gray-300 py-1.5 text-sm outline-none focus:border-kart-blue"
                />
              </div>

              {error && <p className="text-xs font-medium text-red-600">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-sm bg-kart-blue py-3 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                {loading ? "Verifying..." : "Verify & Login"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
