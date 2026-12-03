"use client";

import { LogOut, Search, ShieldCheck, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { LoginModal } from "@/components/auth/LoginModal";
import { logoutSession, testSellerRbac } from "@/lib/authClient";
import { clearSession, setSession } from "@/store/slices/authSlice";
import type { RootState } from "@/store/store";

export function StorefrontHeader() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { user, accessToken } = useSelector((state: RootState) => state.auth);
  const totalItems = useSelector((state: RootState) => state.cart.totalItems);

  const [query, setQuery] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [rbacFeedback, setRbacFeedback] = useState<string | null>(null);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  async function handleLogout() {
    await logoutSession();
    dispatch(clearSession());
    setRbacFeedback(null);
  }

  async function handleTestRbac() {
    if (!accessToken) return;
    const result = await testSellerRbac(accessToken);
    setRbacFeedback(`HTTP ${result.status}: ${result.message}`);
  }

  return (
    <>
      <header className="sticky top-0 z-40 bg-kart-blue text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 sm:gap-5">
          <Link href="/" className="flex shrink-0 flex-col leading-none">
            <span className="text-xl font-bold italic tracking-tight">Kart</span>
            <span className="text-[11px] italic text-gray-100">
              Explore <span className="font-semibold text-kart-yellow">Plus</span>
            </span>
          </Link>

          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-1 items-center rounded-sm bg-white px-3 py-1.5 text-sm text-gray-800 shadow-sm"
          >
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search for products, brands and more"
              className="w-full bg-transparent outline-none"
            />
            <button type="submit" aria-label="Search">
              <Search className="h-4 w-4 text-kart-blue" />
            </button>
          </form>

          {user ? (
            <div className="flex items-center gap-2.5 text-sm">
              <div className="hidden flex-col text-right leading-tight sm:flex">
                <span className="font-semibold">{user.name ?? user.email}</span>
                <span className="text-[11px] text-kart-yellow">{user.role}</span>
              </div>
              <button
                type="button"
                onClick={handleTestRbac}
                title="Test Seller RBAC Route"
                className="hidden items-center gap-1 rounded-sm bg-white/15 px-2.5 py-1 text-xs font-medium hover:bg-white/25 md:flex"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                RBAC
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
              className="rounded-sm bg-white px-6 py-1 text-sm font-semibold text-kart-blue hover:bg-gray-100"
            >
              Login
            </button>
          )}

          <Link href="/seller" className="hidden text-sm font-semibold hover:underline md:inline">
            Become a Seller
          </Link>
          <Link href="/cart" className="flex items-center gap-1.5 text-sm font-semibold">
            <ShoppingCart className="h-4 w-4" />
            <span>Cart ({totalItems})</span>
          </Link>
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
        onSuccess={(newSession) => dispatch(setSession(newSession))}
      />
    </>
  );
}
