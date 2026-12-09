"use client";

import type { AuthSessionResponse } from "@kart/shared";
import { KeyRound, Mail, ShieldCheck, UserPlus, X } from "lucide-react";
import { useState } from "react";
import {
  loginWithPassword,
  registerWithPassword,
  sendOtp,
  solveAltchaPowBase64,
  StepUpChallengeError,
  verifyOtp,
  type AltchaChallengePayload,
} from "@/lib/authClient";

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (session: AuthSessionResponse) => void;
}

type AuthMode = "OTP" | "PASSWORD" | "REGISTER";

export function LoginModal({ open, onClose, onSuccess }: LoginModalProps) {
  const [mode, setMode] = useState<AuthMode>("OTP");
  const [step, setStep] = useState<"EMAIL" | "OTP">("EMAIL");
  const [email, setEmail] = useState("customer@kart.local");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [stepUpChallenge, setStepUpChallenge] = useState<AltchaChallengePayload | null>(null);

  if (!open) return null;

  function switchMode(next: AuthMode) {
    setMode(next);
    setStep("EMAIL");
    setError(null);
    setInfo(null);
    setStepUpChallenge(null);
  }

  function finishLogin(session: AuthSessionResponse) {
    onSuccess(session);
    setStep("EMAIL");
    setOtp("");
    setPassword("");
    setInfo(null);
    setStepUpChallenge(null);
    onClose();
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await sendOtp(email);
      setStepUpChallenge(null);
      setInfo(`${res.message}. Check Mailpit at http://localhost:8025`);
      setStep("OTP");
    } catch (err) {
      if (err instanceof StepUpChallengeError) {
        setStepUpChallenge(err.challenge);
        setError("High OTP velocity detected — complete instant Altcha Proof-of-Work below.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to send OTP");
      }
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
      finishLogin(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to verify OTP");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const session = await loginWithPassword(email, password);
      finishLogin(session);
    } catch (err) {
      if (err instanceof StepUpChallengeError) {
        setStepUpChallenge(err.challenge);
        setError("Multiple failed attempts — complete instant Altcha Proof-of-Work below.");
      } else {
        setError(err instanceof Error ? err.message : "Invalid email or password");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const session = await registerWithPassword(name, email, password);
      finishLogin(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account");
    } finally {
      setLoading(false);
    }
  }

  async function handleSolveStepUp() {
    if (!stepUpChallenge) return;
    setLoading(true);
    setError(null);
    try {
      const powPayload = await solveAltchaPowBase64(stepUpChallenge);
      if (mode === "OTP") {
        const res = await sendOtp(email, powPayload);
        setStepUpChallenge(null);
        setInfo(`${res.message}. Verified via Altcha PoW.`);
        setStep("OTP");
      } else {
        const session = await loginWithPassword(email, password, powPayload);
        finishLogin(session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Security challenge failed");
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
            <h2 className="text-2xl font-bold">
              {mode === "REGISTER" ? "Looks like you're new here!" : "Login"}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-blue-100">
              {mode === "REGISTER"
                ? "Sign up with your email & password to get started"
                : "Get access to your Orders, Wishlist and Recommendations"}
            </p>
          </div>
          <div className="rounded-sm bg-blue-700/50 p-3 text-xs text-blue-100">
            Seeded test accounts:
            <br />• <code>customer@kart.local</code>
            <br />• <code>seller@kart.local</code>
            <br />• <code>admin@kart.local</code>
            <br />
            Demo Password: <code>Kart@1234</code>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="flex-1 p-7 sm:p-8">
          {/* Auth Method Tabs */}
          <div className="mb-5 flex border-b border-gray-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => switchMode("OTP")}
              className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 transition ${
                mode === "OTP"
                  ? "border-kart-blue text-kart-blue"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              Email OTP
            </button>
            <button
              type="button"
              onClick={() => switchMode("PASSWORD")}
              className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 transition ${
                mode === "PASSWORD"
                  ? "border-kart-blue text-kart-blue"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Password
            </button>
            <button
              type="button"
              onClick={() => switchMode("REGISTER")}
              className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 transition ${
                mode === "REGISTER"
                  ? "border-kart-blue text-kart-blue"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Sign Up
            </button>
          </div>

          {mode === "PASSWORD" ? (
            <form onSubmit={handlePasswordLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-600">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full border-b-2 border-gray-300 py-2 text-sm outline-none focus:border-kart-blue"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="mt-1 w-full border-b-2 border-gray-300 py-2 text-sm outline-none focus:border-kart-blue"
                />
              </div>

              {error && <p className="text-xs font-medium text-red-600">{error}</p>}

              {stepUpChallenge && (
                <div className="rounded-sm border border-amber-200 bg-amber-50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-amber-900">
                      <ShieldCheck className="h-4 w-4 text-amber-700" />
                      Altcha Proof-of-Work Required
                    </span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleSolveStepUp()}
                      className="rounded-sm bg-kart-blue px-3 py-1 font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      Verify &amp; Sign In
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-sm bg-kart-orange py-3 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                {loading ? "Signing in..." : "Sign in with Password"}
              </button>
            </form>
          ) : mode === "REGISTER" ? (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-600">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="mt-1 w-full border-b-2 border-gray-300 py-1.5 text-sm outline-none focus:border-kart-blue"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full border-b-2 border-gray-300 py-1.5 text-sm outline-none focus:border-kart-blue"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600">
                  Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="mt-1 w-full border-b-2 border-gray-300 py-1.5 text-sm outline-none focus:border-kart-blue"
                />
              </div>

              {error && <p className="text-xs font-medium text-red-600">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-sm bg-kart-blue py-3 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                {loading ? "Creating account..." : "Create Account"}
              </button>
            </form>
          ) : step === "EMAIL" ? (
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

              {stepUpChallenge && (
                <div className="rounded-sm border border-amber-200 bg-amber-50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-amber-900">
                      <ShieldCheck className="h-4 w-4 text-amber-700" />
                      Altcha Proof-of-Work Required
                    </span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleSolveStepUp()}
                      className="rounded-sm bg-kart-blue px-3 py-1 font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      Verify &amp; Send OTP
                    </button>
                  </div>
                </div>
              )}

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
