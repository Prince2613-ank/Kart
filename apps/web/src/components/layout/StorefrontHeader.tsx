"use client";

import type { AuthSessionResponse } from "@kart/shared";
import { LogOut, ShieldCheck, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { LoginModal } from "@/components/auth/LoginModal";
import { SearchAutocomplete } from "@/components/search/SearchAutocomplete";
import { logoutSession, testSellerRbac } from "@/lib/authClient";
import { clearGuestCart, fetchCart, getGuestCart, mergeGuestCartApi } from "@/lib/cartClient";
import { clearSession, setSession } from "@/store/slices/authSlice";
import { setCartCount } from "@/store/slices/cartSlice";
import type { RootState } from "@/store/store";

export function StorefrontHeader() {
  const dispatch = useDispatch();
  const { user, accessToken } = useSelector((state: RootState) => state.auth);
  const totalItems = useSelector((state: RootState) => state.cart.totalItems);

  const [loginOpen, setLoginOpen] = useState(false);
  const [rbacFeedback, setRbacFeedback] = useState<string | null>(null);

  async function handleLoginSuccess(newSession: AuthSessionResponse) {
    dispatch(setSession(newSession));
    try {
      const guestItems = getGuestCart();
      const cart =
        guestItems.length > 0
          ? await mergeGuestCartApi(newSession.accessToken, guestItems)
          : await fetchCart(newSession.accessToken);
      if (guestItems.length > 0) clearGuestCart();
      dispatch(setCartCount(cart.summary.itemCount));
    } catch {
      // Keep UI responsive if cart sync fails transiently
    }
  }

  async function handleLogout() {
    await logoutSession();
    dispatch(clearSession());
    const guestItems = getGuestCart();
    dispatch(setCartCount(guestItems.reduce((s, i) => s + i.quantity, 0)));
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

          <Suspense
            fallback={
              <div className="flex-1 rounded-sm bg-white px-3 py-1.5 text-sm text-gray-400">
                Search for products, brands and more
              </div>
            }
          >
            <SearchAutocomplete />
          </Suspense>

          {user ? (
            <div className="flex items-center gap-2.5 text-sm">
              <div className="hidden flex-col text-right leading-tight sm:flex">
                <span className="font-semibold">{user.name ?? user.email}</span>
                <span className="text-[11px] text-kart-yellow">{user.role}</span>
              </div>
              <Link
                href="/orders"
                className="hidden rounded-sm bg-white/15 px-2.5 py-1 text-xs font-semibold hover:bg-white/25 sm:inline-block"
              >
                My Orders
              </Link>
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
            {user?.role === "SELLER" || user?.role === "ADMIN" ? "Seller Hub" : "Become a Seller"}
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
        onSuccess={(newSession) => void handleLoginSuccess(newSession)}
      />
    </>
  );
}
