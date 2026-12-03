"use client";

import type { AuthSessionResponse } from "@kart/shared";
import { LogOut, Search, ShieldCheck, ShoppingCart } from "lucide-react";
import { useEffect, useState } from "react";
import { LoginModal } from "@/components/auth/LoginModal";
import { logoutSession, refreshSession, testSellerRbac } from "@/lib/authClient";

export function StorefrontHeader() {
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [rbacFeedback, setRbacFeedback] = useState<string | null>(null);

  useEffect(() => {
    void refreshSession()
      .then((res) => {
        if (res) setSession(res);
      })
      .catch(() => {
        // Not logged in yet
      });
  }, []);

  async function handleLogout() {
    await logoutSession();
    setSession(null);
    setRbacFeedback(null);
  }

  async function handleTestRbac() {
    if (!session) return;
    const result = await testSellerRbac(session.accessToken);
    setRbacFeedback(`HTTP ${result.status}: ${result.message}`);
  }

  return (
    <>
      <header className="sticky top-0 z-40 bg-kart-blue text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-2.5">
          <div className="flex flex-col leading-none">
            <span className="text-xl font-bold italic tracking-tight">Kart</span>
            <span className="text-[11px] italic text-gray-100">
              Explore <span className="font-semibold text-kart-yellow">Plus</span>
            </span>
          </div>

          <div className="flex flex-1 items-center rounded-sm bg-white px-3 py-1.5 text-sm text-gray-800 shadow-sm">
            <input
              type="text"
              readOnly
              placeholder="Search for products, brands and more (Phase 3)"
              className="w-full bg-transparent outline-none"
            />
            <Search className="h-4 w-4 text-kart-blue" />
          </div>

          {session ? (
            <div className="flex items-center gap-3 text-sm">
              <div className="hidden flex-col text-right leading-tight sm:flex">
                <span className="font-semibold">{session.user.name ?? session.user.email}</span>
                <span className="text-[11px] text-kart-yellow">{session.user.role}</span>
              </div>
              <button
                type="button"
                onClick={handleTestRbac}
                title="Test Seller RBAC Route"
                className="flex items-center gap-1 rounded-sm bg-white/15 px-2.5 py-1 text-xs font-medium hover:bg-white/25"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                RBAC Check
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1 rounded-sm bg-white px-3 py-1 text-xs font-semibold text-kart-blue hover:bg-gray-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="rounded-sm bg-white px-7 py-1 text-sm font-semibold text-kart-blue hover:bg-gray-100"
            >
              Login
            </button>
          )}

          <span className="hidden text-sm font-semibold md:inline">Become a Seller</span>
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <ShoppingCart className="h-4 w-4" />
            Cart (0)
          </span>
        </div>

        {rbacFeedback && (
          <div className="bg-blue-900 px-4 py-1 text-center text-xs text-blue-100">
            <code>GET /api/v1/auth/seller-check</code> → <strong>{rbacFeedback}</strong>
          </div>
        )}
      </header>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={(newSession) => setSession(newSession)}
      />
    </>
  );
}
