"use client";

import type { CartResponse } from "@kart/shared";
import { Minus, Plus, ShieldCheck, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import {
  fetchCart,
  getGuestCart,
  previewGuestCart,
  removeCartItemApi,
  setGuestCart,
  updateCartItemApi,
} from "@/lib/cartClient";
import { formatPaiseToInr } from "@/lib/formatPrice";
import { setCartCount } from "@/store/slices/cartSlice";
import type { RootState } from "@/store/store";

export default function CartPage() {
  const dispatch = useDispatch();
  const { accessToken, hydrated } = useSelector((state: RootState) => state.auth);

  const [cart, setCart] = useState<CartResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCart = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const nextCart = accessToken
        ? await fetchCart(accessToken)
        : await previewGuestCart(getGuestCart());
      setCart(nextCart);
      dispatch(setCartCount(nextCart.summary.itemCount));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load cart");
    } finally {
      setLoading(false);
    }
  }, [accessToken, dispatch]);

  useEffect(() => {
    if (!hydrated) return;
    void loadCart();
  }, [hydrated, loadCart]);

  async function handleQtyChange(itemId: string, variantId: string, newQty: number) {
    if (newQty < 1) return;
    setError(null);
    try {
      if (accessToken) {
        const updated = await updateCartItemApi(accessToken, itemId, { quantity: newQty });
        setCart(updated);
        dispatch(setCartCount(updated.summary.itemCount));
      } else {
        const guest = getGuestCart().map((i) =>
          i.variantId === variantId ? { ...i, quantity: newQty } : i
        );
        setGuestCart(guest);
        await loadCart();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update quantity");
    }
  }

  async function handleRemove(itemId: string, variantId: string) {
    setError(null);
    try {
      if (accessToken) {
        const updated = await removeCartItemApi(accessToken, itemId);
        setCart(updated);
        dispatch(setCartCount(updated.summary.itemCount));
      } else {
        const guest = getGuestCart().filter((i) => i.variantId !== variantId);
        setGuestCart(guest);
        await loadCart();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove item");
    }
  }

  async function handleSaveToggle(itemId: string, savedForLater: boolean) {
    if (!accessToken) return;
    setError(null);
    try {
      const updated = await updateCartItemApi(accessToken, itemId, { savedForLater });
      setCart(updated);
      dispatch(setCartCount(updated.summary.itemCount));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update item");
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-6 sm:px-4">
        {error && (
          <div className="mb-4 rounded-sm border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-sm bg-white p-12 text-center text-sm text-gray-500 shadow-sm">
            Loading your cart...
          </div>
        ) : !cart || (cart.items.length === 0 && cart.savedItems.length === 0) ? (
          <div className="rounded-sm border border-gray-200 bg-white p-12 text-center shadow-sm">
            <ShoppingBag className="mx-auto h-12 w-12 text-kart-blue opacity-80" />
            <h1 className="mt-4 text-lg font-semibold text-gray-900">Your cart is empty!</h1>
            <p className="mt-1 text-sm text-gray-500">Add items to it now.</p>
            <Link
              href="/search"
              className="mt-5 inline-block rounded-sm bg-kart-blue px-8 py-2.5 text-sm font-semibold text-white shadow-sm"
            >
              Shop now
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left Cart Items + Saved For Later */}
            <div className="space-y-4 lg:col-span-8">
              <div className="rounded-sm border border-gray-200 bg-white shadow-sm">
                <div className="border-b border-gray-200 px-5 py-3.5">
                  <h1 className="text-base font-bold text-gray-900">
                    My Cart ({cart.summary.itemCount})
                  </h1>
                </div>

                {cart.items.length === 0 ? (
                  <div className="p-6 text-sm text-gray-500">No active items in cart.</div>
                ) : (
                  <div className="divide-y divide-gray-200">
                    {cart.items.map((item) => (
                      <div key={item.id} className="flex flex-col gap-4 p-5 sm:flex-row">
                        <Link
                          href={`/p/${item.slug}`}
                          className="flex h-28 w-28 shrink-0 items-center justify-center bg-gray-50 p-2"
                        >
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="max-h-24 w-auto object-contain"
                          />
                        </Link>

                        <div className="flex-1 space-y-2">
                          <Link
                            href={`/p/${item.slug}`}
                            className="text-base font-medium text-gray-900 hover:text-kart-blue"
                          >
                            {item.title}
                          </Link>
                          <p className="text-xs text-gray-500">
                            Seller: {item.sellerName} • Stock: {item.availableQty} left
                          </p>

                          <div className="flex flex-wrap items-baseline gap-2.5">
                            <span className="text-lg font-bold text-gray-900">
                              {formatPaiseToInr(item.sellingPricePaise * item.quantity)}
                            </span>
                            {item.mrpPaise > item.sellingPricePaise && (
                              <>
                                <span className="text-xs text-gray-500 line-through">
                                  {formatPaiseToInr(item.mrpPaise * item.quantity)}
                                </span>
                                <span className="text-xs font-bold text-kart-green">
                                  {item.discountPercent}% Off
                                </span>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-4 pt-2">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={item.quantity <= 1}
                                onClick={() =>
                                  void handleQtyChange(item.id, item.variantId, item.quantity - 1)
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 text-gray-700 disabled:opacity-40"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-8 border border-gray-300 py-0.5 text-center text-xs font-bold">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={item.quantity >= item.availableQty}
                                onClick={() =>
                                  void handleQtyChange(item.id, item.variantId, item.quantity + 1)
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 text-gray-700 disabled:opacity-40"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {accessToken && (
                              <button
                                type="button"
                                onClick={() => void handleSaveToggle(item.id, true)}
                                className="text-xs font-bold uppercase text-gray-800 hover:text-kart-blue"
                              >
                                Save for later
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => void handleRemove(item.id, item.variantId)}
                              className="text-xs font-bold uppercase text-gray-800 hover:text-red-600"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {cart.items.length > 0 && (
                  <div className="flex justify-end border-t border-gray-200 bg-white px-5 py-4 shadow-inner">
                    <Link
                      href="/checkout"
                      className="rounded-sm bg-kart-orange px-10 py-3 text-sm font-bold uppercase text-white shadow-sm hover:opacity-95"
                    >
                      Place Order
                    </Link>
                  </div>
                )}
              </div>

              {/* Saved For Later */}
              {cart.savedItems.length > 0 && (
                <div className="rounded-sm border border-gray-200 bg-white shadow-sm">
                  <div className="border-b border-gray-200 px-5 py-3">
                    <h2 className="text-sm font-bold text-gray-900">
                      Saved For Later ({cart.savedItems.length})
                    </h2>
                  </div>
                  <div className="divide-y divide-gray-200">
                    {cart.savedItems.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-4 p-4">
                        <div className="min-w-0">
                          <Link
                            href={`/p/${item.slug}`}
                            className="truncate text-sm font-medium text-gray-900 hover:text-kart-blue"
                          >
                            {item.title}
                          </Link>
                          <div className="mt-1 text-sm font-bold text-gray-900">
                            {formatPaiseToInr(item.sellingPricePaise)}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-3">
                          <button
                            type="button"
                            onClick={() => void handleSaveToggle(item.id, false)}
                            className="text-xs font-bold uppercase text-kart-blue hover:underline"
                          >
                            Move to Cart
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemove(item.id, item.variantId)}
                            className="text-xs font-bold uppercase text-gray-600 hover:text-red-600"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Price Details Sidebar */}
            <aside className="lg:col-span-4">
              <div className="sticky top-16 rounded-sm border border-gray-200 bg-white shadow-sm">
                <div className="border-b border-gray-200 px-5 py-3">
                  <h2 className="text-sm font-bold uppercase text-gray-500">Price Details</h2>
                </div>

                <div className="space-y-3 p-5 text-sm">
                  <div className="flex justify-between">
                    <span>Price ({cart.summary.itemCount} items)</span>
                    <span>{formatPaiseToInr(cart.summary.totalMrpPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span className="text-kart-green">
                      − {formatPaiseToInr(cart.summary.totalDiscountPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery Charges</span>
                    <span className="text-kart-green">
                      {cart.summary.deliveryFeePaise === 0
                        ? "FREE"
                        : formatPaiseToInr(cart.summary.deliveryFeePaise)}
                    </span>
                  </div>

                  <div className="flex justify-between border-y border-dashed border-gray-300 py-3.5 text-base font-bold text-gray-900">
                    <span>Total Amount</span>
                    <span>{formatPaiseToInr(cart.summary.totalPayablePaise)}</span>
                  </div>

                  {cart.summary.totalSavingsPaise > 0 && (
                    <p className="text-xs font-bold text-kart-green">
                      You will save {formatPaiseToInr(cart.summary.totalSavingsPaise)} on this order
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
                  <ShieldCheck className="h-5 w-5 shrink-0 text-gray-400" />
                  <span>Safe and Secure Payments. Easy returns. 100% Authentic products.</span>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
