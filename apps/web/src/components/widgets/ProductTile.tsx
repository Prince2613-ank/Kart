import type { ProductCardSummary } from "@kart/shared";
import { ShieldCheck, Star } from "lucide-react";
import Link from "next/link";
import { formatPaiseToInr } from "@/lib/formatPrice";
import { ProductTileActions } from "./ProductTileActions";

export function ProductTile({ product }: { product: ProductCardSummary }) {
  return (
    <Link
      href={`/p/${product.slug}`}
      className="group flex flex-col justify-between rounded-sm border border-gray-200 bg-white p-3 transition hover:shadow-md"
    >
      <div>
        <div className="relative flex h-40 w-full items-center justify-center overflow-hidden rounded-sm bg-white p-2">
          <ProductTileActions
            variantId={product.variantId}
            title={product.title}
            imageUrl={product.imageUrl}
          />
          <img
            src={product.imageUrl}
            alt={product.title}
            loading="lazy"
            className="max-h-36 w-auto object-contain transition-transform duration-200 group-hover:scale-105"
          />
          {!product.inStock && (
            <span className="absolute bottom-1 left-1 rounded-sm bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              Out of Stock
            </span>
          )}
        </div>

        <h3 className="mt-3 line-clamp-2 text-sm font-medium text-gray-800 group-hover:text-kart-blue">
          {product.title}
        </h3>
      </div>

      <div className="mt-2 space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-0.5 rounded-sm bg-kart-green px-1.5 py-0.5 text-[11px] font-bold text-white">
            {Number(product.ratingAvg).toFixed(1)}
            <Star className="h-2.5 w-2.5 fill-current" />
          </span>
          <span className="text-xs text-gray-500">({product.ratingCount.toLocaleString()})</span>
          {product.isAssured && (
            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-kart-blue">
              <ShieldCheck className="h-3.5 w-3.5" />
              Assured
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-base font-bold text-gray-900">
            {formatPaiseToInr(product.sellingPricePaise)}
          </span>
          {product.mrpPaise > product.sellingPricePaise && (
            <>
              <span className="text-xs text-gray-500 line-through">
                {formatPaiseToInr(product.mrpPaise)}
              </span>
              <span className="text-xs font-semibold text-kart-green">
                {product.discountPercent}% off
              </span>
            </>
          )}
        </div>
      </div>
    </Link>
  );
}
