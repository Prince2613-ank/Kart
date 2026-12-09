"use client";

import type { AuthSessionResponse } from "@kart/shared";
import {
  ChevronDown,
  Heart,
  LogOut,
  Package,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Store,
  User,
} from "lucide-react";
import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { LoginModal } from "@/components/auth/LoginModal";
import { SearchAutocomplete } from "@/components/search/SearchAutocomplete";
import { logoutSession, testSellerRbac } from "@/lib/authClient";
import { clearGuestCart, fetchCart, getGuestCart, mergeGuestCartApi } from "@/lib/cartClient";
import { fetchWishlistApi } from "@/lib/commerceClient";
import { clearSession, setSession } from "@/store/slices/authSlice";
import { setCartCount } from "@/store/slices/cartSlice";
import { clearWishlist, setWishlistIds } from "@/store/slices/wishlistSlice";
import type { RootState } from "@/store/store";

export function StorefrontHeader() {
  const dispatch = useDispatch();
  const { user, accessToken } = useSelector((state: RootState) => state.auth);
  const totalItems = useSelector((state: RootState) => state.cart.totalItems);
  const wishlistCount = useSelector((state: RootState) => state.wishlist.variantIds.length);

  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [rbacFeedback, setRbacFeedback] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  async function handleLoginSuccess(newSession: AuthSessionResponse) {
    dispatch(setSession(newSession));
    try {
      const guestItems = getGuestCart();
      const [cart, wishlist] = await Promise.all([
        guestItems.length > 0
          ? mergeGuestCartApi(newSession.accessToken, guestItems)
          : fetchCart(newSession.accessToken),
        fetchWishlistApi(newSession.accessToken).catch(() => ({ items: [], variantIds: [] })),
      ]);
      if (guestItems.length > 0) clearGuestCart();
      dispatch(setCartCount(cart.summary.itemCount));
      dispatch(setWishlistIds(wishlist.variantIds));
    } catch {
      // Keep UI responsive if sync fails transiently
    }
  }

  async function handleLogout() {
    await logoutSession(accessToken ?? undefined);
    dispatch(clearSession());
    dispatch(clearWishlist());
    const guestItems = getGuestCart();
    dispatch(setCartCount(guestItems.reduce((s, i) => s + i.quantity, 0)));
    setRbacFeedback(null);
    setMenuOpen(false);
  }

  async function handleTestRbac() {
    if (!accessToken) return;
    const result = await testSellerRbac(accessToken);
    setRbacFeedback(`HTTP ${result.status}: ${result.message}`);
    setMenuOpen(false);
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
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-sm font-semibold hover:bg-white/15"
              >
                <User className="h-4 w-4" />
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {user.name ?? user.email.split("@")[0]}
                </span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full z-50 mt-1.5 w-56 rounded-sm border border-gray-200 bg-white py-1.5 text-xs text-gray-800 shadow-lg">
                  <div className="border-b border-gray-100 px-3.5 py-2">
                    <p className="truncate font-bold text-gray-900">{user.name ?? user.email}</p>
                    <p className="text-[10px] font-semibold uppercase text-kart-blue">
                      {user.role} Account
                    </p>
                  </div>

                  <Link
                    href="/account"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-blue-50"
                  >
                    <User className="h-3.5 w-3.5 text-kart-blue" />
                    My Profile &amp; Coupons
                  </Link>
                  <Link
                    href="/orders"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-blue-50"
                  >
                    <Package className="h-3.5 w-3.5 text-kart-blue" />
                    My Orders
                  </Link>
                  <Link
                    href="/wishlist"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center justify-between px-3.5 py-2 hover:bg-blue-50"
                  >
                    <span className="flex items-center gap-2.5">
                      <Heart className="h-3.5 w-3.5 text-red-500" />
                      Wishlist
                    </span>
                    <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-700">
                      {wishlistCount}
                    </span>
                  </Link>
                  <Link
                    href="/compare"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-blue-50"
                  >
                    <Scale className="h-3.5 w-3.5 text-kart-blue" />
                    Compare Products
                  </Link>
                  {(user.role === "SELLER" || user.role === "ADMIN") && (
                    <Link
                      href="/seller"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2 font-semibold text-kart-blue hover:bg-blue-50"
                    >
                      <Store className="h-3.5 w-3.5" />
                      Seller Hub
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleTestRbac()}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left hover:bg-blue-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-kart-blue" />
                    Verify RBAC Guard
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="flex w-full items-center gap-2.5 border-t border-gray-100 px-3.5 py-2 text-left font-semibold text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Logout
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="rounded-sm bg-white px-5 py-1 text-sm font-semibold text-kart-blue hover:bg-gray-100"
            >
              Login
            </button>
          )}

          <Link
            href="/wishlist"
            title="Wishlist"
            className="hidden items-center gap-1 text-sm font-semibold hover:underline sm:flex"
          >
            <Heart className="h-4 w-4" />
            <span className="hidden lg:inline">Wishlist</span>
            {wishlistCount > 0 && (
              <span className="rounded-full bg-kart-yellow px-1.5 text-[10px] font-bold text-gray-900">
                {wishlistCount}
              </span>
            )}
          </Link>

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
