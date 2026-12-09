"use client";

import { ShoppingCart, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { addToCartApi, addToGuestCart } from "@/lib/cartClient";
import { setCartCount } from "@/store/slices/cartSlice";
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

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeImage = images[selectedIdx] ?? images[0] ?? "";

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

        {/* Main Image + Hover Zoom */}
        <div className="group relative flex h-80 flex-1 items-center justify-center overflow-hidden bg-gray-50 p-4 sm:h-96">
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
