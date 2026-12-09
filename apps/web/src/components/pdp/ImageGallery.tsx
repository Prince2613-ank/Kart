"use client";

import { Heart, Scale, Share2, ShoppingCart, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { addToCartApi, addToGuestCart } from "@/lib/cartClient";
import { getCompareItems, toggleCompareItem, toggleWishlistApi } from "@/lib/commerceClient";
import { setCartCount } from "@/store/slices/cartSlice";
import { setWishlistIds } from "@/store/slices/wishlistSlice";
import type { RootState } from "@/store/store";

interface ImageGalleryProps {
  title: string;
  images: string[];
  variantId: string;
  inStock: boolean;
}

export function ImageGallery({ title, images, variantId, inStock }: ImageGalleryProps) {
  const router = useRouter();
  const dispatch = useDispatch();
  const accessToken = useSelector((state: RootState) => state.auth.accessToken);
  const wishlistIds = useSelector((state: RootState) => state.wishlist.variantIds);
  const wishlisted = wishlistIds.includes(variantId);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [inCompare, setInCompare] = useState(false);

  const activeImage = images[selectedIdx] ?? images[0] ?? "";

  useEffect(() => {
    const sync = () => setInCompare(getCompareItems().some((x) => x.variantId === variantId));
    sync();
    window.addEventListener("kart-compare-updated", sync);
    return () => window.removeEventListener("kart-compare-updated", sync);
  }, [variantId]);

  async function handleAdd(goToCartAfter: boolean) {
    if (!inStock) return;
    setBusy(true);
    setFeedback(null);

    try {
      if (accessToken) {
        const cart = await addToCartApi(accessToken, variantId, 1);
        dispatch(setCartCount(cart.summary.itemCount));
      } else {
        const count = addToGuestCart(variantId, 1);
        dispatch(setCartCount(count));
      }

      if (goToCartAfter) {
        router.push("/cart");
      } else {
        setFeedback("Added to Cart");
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Unable to add item");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleWishlist() {
    if (!accessToken) {
      setFeedback("Login to save to Wishlist");
      return;
    }
    try {
      const res = await toggleWishlistApi(accessToken, variantId);
      dispatch(setWishlistIds(res.variantIds));
      setFeedback(res.wishlisted ? "Saved to Wishlist" : "Removed from Wishlist");
    } catch {
      setFeedback("Unable to update Wishlist");
    }
  }

  function handleShare() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(window.location.href);
      setFeedback("Product link copied to clipboard");
    }
  }

  function handleToggleCompare() {
    const updated = toggleCompareItem({ variantId, title, imageUrl: activeImage });
    setInCompare(updated.some((x) => x.variantId === variantId));
  }

  return (
    <div className="md:sticky md:top-16">
      <div className="flex flex-col-reverse gap-3 rounded-sm border border-gray-200 bg-white p-4 sm:flex-row">
        {/* Thumbnail Strip */}
        <div className="flex gap-2 overflow-x-auto sm:w-16 sm:flex-col">
          {images.map((img, idx) => (
            <button
              key={`${img}-${idx}`}
              type="button"
              onMouseEnter={() => setSelectedIdx(idx)}
              onClick={() => setSelectedIdx(idx)}
              className={`h-16 w-16 shrink-0 overflow-hidden rounded-sm border p-1 ${
                idx === selectedIdx ? "border-kart-blue ring-1 ring-kart-blue" : "border-gray-200"
              }`}
            >
              <img src={img} alt={`${title} ${idx + 1}`} className="h-full w-full object-contain" />
            </button>
          ))}
        </div>

        {/* Main Image + Hover Zoom + Corner Actions */}
        <div className="group relative flex h-80 flex-1 items-center justify-center overflow-hidden bg-white p-4 sm:h-96">
          <div className="absolute right-2 top-2 z-10 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void handleToggleWishlist()}
              title={wishlisted ? "Wishlisted" : "Add to Wishlist"}
              aria-label="Wishlist"
              className="rounded-full border border-gray-200 bg-white p-2 shadow-xs hover:scale-105"
            >
              <Heart
                className={`h-4 w-4 ${wishlisted ? "fill-red-500 text-red-500" : "text-gray-400"}`}
              />
            </button>
            <button
              type="button"
              onClick={handleShare}
              title="Copy product link"
              aria-label="Share"
              className="rounded-full border border-gray-200 bg-white p-2 text-gray-500 shadow-xs hover:text-kart-blue"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleCompare}
              title={inCompare ? "Remove from Compare" : "Add to Compare"}
              aria-label="Compare"
              className={`rounded-full border p-2 shadow-xs ${
                inCompare
                  ? "border-kart-blue bg-kart-blue text-white"
                  : "border-gray-200 bg-white text-gray-500 hover:text-kart-blue"
              }`}
            >
              <Scale className="h-4 w-4" />
            </button>
          </div>

          <img
            src={activeImage}
            alt={title}
            className="max-h-80 w-auto object-contain transition-transform duration-300 group-hover:scale-125"
          />
          {!inStock && (
            <div className="absolute inset-x-0 bottom-0 bg-red-600/90 py-1.5 text-center text-xs font-bold uppercase text-white">
              Currently Out of Stock
            </div>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={!inStock || busy}
          onClick={() => void handleAdd(false)}
          className="flex items-center justify-center gap-2 rounded-sm bg-kart-amber py-3.5 text-sm font-bold uppercase text-white shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShoppingCart className="h-4 w-4" />
          Add to Cart
        </button>

        <button
          type="button"
          disabled={!inStock || busy}
          onClick={() => void handleAdd(true)}
          className="flex items-center justify-center gap-2 rounded-sm bg-kart-orange py-3.5 text-sm font-bold uppercase text-white shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Zap className="h-4 w-4 fill-current" />
          Buy Now
        </button>
      </div>

      {feedback && (
        <div className="mt-2 rounded-sm bg-blue-50 px-3 py-2 text-center text-xs font-semibold text-kart-blue">
          {feedback}{" "}
          <button type="button" onClick={() => router.push("/cart")} className="ml-2 underline">
            Go to Cart →
          </button>
        </div>
      )}
    </div>
  );
}
