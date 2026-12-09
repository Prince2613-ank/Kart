"use client";

import { Heart, Scale } from "lucide-react";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { getCompareItems, toggleCompareItem, toggleWishlistApi } from "@/lib/commerceClient";
import { setWishlistIds } from "@/store/slices/wishlistSlice";
import type { RootState } from "@/store/store";

interface ProductTileActionsProps {
  variantId: string;
  title: string;
  imageUrl: string;
}

export function ProductTileActions({ variantId, title, imageUrl }: ProductTileActionsProps) {
  const dispatch = useDispatch();
  const accessToken = useSelector((state: RootState) => state.auth.accessToken);
  const wishlistIds = useSelector((state: RootState) => state.wishlist.variantIds);
  const wishlisted = wishlistIds.includes(variantId);

  const [inCompare, setInCompare] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setInCompare(getCompareItems().some((i) => i.variantId === variantId));
    sync();
    window.addEventListener("kart-compare-updated", sync);
    return () => window.removeEventListener("kart-compare-updated", sync);
  }, [variantId]);

  async function handleWishlistClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!accessToken) {
      setHint("Login to wishlist");
      window.setTimeout(() => setHint(null), 1800);
      return;
    }
    try {
      const res = await toggleWishlistApi(accessToken, variantId);
      dispatch(setWishlistIds(res.variantIds));
    } catch {
      // Keep UI quiet on transient failure
    }
  }

  function handleCompareClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const updated = toggleCompareItem({ variantId, title, imageUrl });
    setInCompare(updated.some((i) => i.variantId === variantId));
  }

  return (
    <>
      <button
        type="button"
        onClick={(e) => void handleWishlistClick(e)}
        aria-label={wishlisted ? "Remove from Wishlist" : "Add to Wishlist"}
        title={wishlisted ? "Wishlisted" : "Add to Wishlist"}
        className="absolute right-1.5 top-1.5 z-10 rounded-full bg-white/90 p-1.5 shadow-xs transition hover:scale-110"
      >
        <Heart
          className={`h-4 w-4 ${wishlisted ? "fill-red-500 text-red-500" : "text-gray-400"}`}
        />
      </button>

      <button
        type="button"
        onClick={handleCompareClick}
        aria-label={inCompare ? "Remove from Compare" : "Add to Compare"}
        title="Add to Compare"
        className={`absolute left-1.5 top-1.5 z-10 flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-semibold shadow-xs transition ${
          inCompare
            ? "bg-kart-blue text-white"
            : "bg-white/90 text-gray-600 opacity-90 hover:text-kart-blue"
        }`}
      >
        <Scale className="h-3 w-3" />
        {inCompare ? "Added" : "Compare"}
      </button>

      {hint && (
        <span className="absolute bottom-1 right-1 z-10 rounded-sm bg-gray-900/85 px-2 py-0.5 text-[10px] text-white">
          {hint}
        </span>
      )}
    </>
  );
}
