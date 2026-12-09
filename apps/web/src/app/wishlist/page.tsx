"use client";

import type { WishlistItemDto } from "@kart/shared";
import { Heart, ShoppingCart, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import { addToCartApi } from "@/lib/cartClient";
import { fetchWishlistApi, toggleWishlistApi } from "@/lib/commerceClient";
import { formatPaiseToInr } from "@/lib/formatPrice";
import { setCartCount } from "@/store/slices/cartSlice";
import { setWishlistIds } from "@/store/slices/wishlistSlice";
import type { RootState } from "@/store/store";

export default function WishlistPage() {
  const dispatch = useDispatch();
  const { accessToken, hydrated } = useSelector((state: RootState) => state.auth);
  const [items, setItems] = useState<WishlistItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadWishlist = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchWishlistApi(accessToken);
      setItems(res.items);
      dispatch(setWishlistIds(res.variantIds));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load wishlist");
    } finally {
      setLoading(false);
    }
  }, [accessToken, dispatch]);

  useEffect(() => {
    if (!hydrated) return;
    void loadWishlist();
  }, [hydrated, loadWishlist]);

  async function handleRemove(variantId: string) {
    if (!accessToken) return;
    setBusyId(variantId);
    try {
      const res = await toggleWishlistApi(accessToken, variantId);
      dispatch(setWishlistIds(res.variantIds));
      setItems((prev) => prev.filter((item) => item.variantId !== variantId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update wishlist");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMoveToCart(item: WishlistItemDto) {
    if (!accessToken) return;
    setBusyId(item.variantId);
    setMessage(null);
    try {
      const cart = await addToCartApi(accessToken, item.variantId, 1);
      dispatch(setCartCount(cart.summary.itemCount));
      const res = await toggleWishlistApi(accessToken, item.variantId);
      dispatch(setWishlistIds(res.variantIds));
      setItems((prev) => prev.filter((x) => x.variantId !== item.variantId));
      setMessage(`Moved "${item.product.title}" to your Cart.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move to cart");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-6 sm:px-4">
        <div className="rounded-sm border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3.5">
            <h1 className="flex items-center gap-2 text-lg font-bold text-gray-900">
              <Heart className="h-5 w-5 fill-red-500 text-red-500" />
              My Wishlist ({items.length})
            </h1>
            <Link href="/search" className="text-xs font-bold text-kart-blue hover:underline">
              Explore Products →
            </Link>
          </div>

          {message && (
            <div className="m-4 rounded-sm border border-green-200 bg-green-50 px-4 py-2 text-xs font-semibold text-green-800">
              {message}
            </div>
          )}
          {error && (
            <div className="m-4 rounded-sm border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {!hydrated || loading ? (
            <div className="p-10 text-center text-sm text-gray-500">Loading wishlist...</div>
          ) : !accessToken ? (
            <div className="p-10 text-center text-sm text-gray-600">
              Please click <strong>Login</strong> in the header to view your saved wishlist.
            </div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center">
              <Heart className="mx-auto h-10 w-10 text-gray-300" />
              <p className="mt-3 text-base font-semibold text-gray-900">Empty Wishlist</p>
              <p className="mt-1 text-xs text-gray-500">
                Tap the heart icon on any product to save it here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {items.map((item) => (
                <div
                  key={item.wishlistId}
                  className="flex flex-wrap items-center justify-between gap-4 p-5"
                >
                  <Link href={`/p/${item.product.slug}`} className="flex items-center gap-4">
                    <img
                      src={item.product.imageUrl}
                      alt={item.product.title}
                      className="h-20 w-20 shrink-0 rounded-sm border border-gray-100 bg-white object-contain p-1"
                    />
                    <div>
                      <h2 className="text-sm font-semibold text-gray-900 hover:text-kart-blue">
                        {item.product.title}
                      </h2>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="text-base font-bold text-gray-900">
                          {formatPaiseToInr(item.product.sellingPricePaise)}
                        </span>
                        {item.product.mrpPaise > item.product.sellingPricePaise && (
                          <>
                            <span className="text-xs text-gray-500 line-through">
                              {formatPaiseToInr(item.product.mrpPaise)}
                            </span>
                            <span className="text-xs font-bold text-kart-green">
                              {item.product.discountPercent}% off
                            </span>
                          </>
                        )}
                      </div>
                      {!item.product.inStock && (
                        <span className="mt-1 inline-block text-xs font-bold text-red-600">
                          Currently Out of Stock
                        </span>
                      )}
                    </div>
                  </Link>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!item.product.inStock || busyId === item.variantId}
                      onClick={() => void handleMoveToCart(item)}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-kart-orange px-4 py-2 text-xs font-bold uppercase text-white disabled:opacity-50"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      Move to Cart
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.variantId}
                      onClick={() => void handleRemove(item.variantId)}
                      title="Remove from Wishlist"
                      className="rounded-sm border border-gray-200 p-2 text-gray-500 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
