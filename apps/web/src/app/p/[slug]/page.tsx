import type { ProductDetailResponse } from "@kart/shared";
import { ShieldCheck, Star, Tag } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import { ImageGallery } from "@/components/pdp/ImageGallery";
import { PincodeChecker } from "@/components/pdp/PincodeChecker";
import { ReviewsSection } from "@/components/pdp/ReviewsSection";
import { SpecsTable } from "@/components/pdp/SpecsTable";
import { VariantSelector } from "@/components/pdp/VariantSelector";
import { formatPaiseToInr } from "@/lib/formatPrice";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

async function fetchProductDetail(slug: string): Promise<ProductDetailResponse | null> {
  try {
    const res = await fetch(`${API_URL}/api/v1/products/${encodeURIComponent(slug)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    return (await res.json()) as ProductDetailResponse;
  } catch {
    return null;
  }
}

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await fetchProductDetail(slug);
  if (!data) {
    notFound();
  }

  const { product, activeVariant, variants, attributeOptions, offers, reviews } = data;

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-4">
        {/* Breadcrumbs */}
        <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
          <Link href="/" className="hover:text-kart-blue">
            Home
          </Link>
          <span>/</span>
          <Link
            href={`/search?category=${encodeURIComponent(product.category.slug)}`}
            className="capitalize hover:text-kart-blue"
          >
            {product.category.name}
          </Link>
          <span>/</span>
          <Link
            href={`/search?brand=${encodeURIComponent(product.brand)}`}
            className="hover:text-kart-blue"
          >
            {product.brand}
          </Link>
          <span>/</span>
          <span className="truncate font-medium text-gray-700">{activeVariant.title}</span>
        </nav>

        <div className="grid grid-cols-1 gap-4 rounded-sm bg-white p-4 shadow-sm md:grid-cols-12 md:p-6">
          {/* Left Sticky Gallery + Buy Actions */}
          <div className="md:col-span-5">
            <ImageGallery
              title={activeVariant.title}
              images={activeVariant.images}
              variantId={activeVariant.variantId}
              inStock={activeVariant.inStock}
            />
          </div>

          {/* Right Product Info */}
          <div className="space-y-4 md:col-span-7">
            <div>
              <h1 className="text-lg font-medium text-gray-900 sm:text-xl">
                {activeVariant.title}
              </h1>

              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1 rounded-sm bg-kart-green px-2 py-0.5 text-xs font-bold text-white">
                  {Number(product.ratingAvg).toFixed(1)}
                  <Star className="h-3 w-3 fill-current" />
                </span>
                <span className="text-sm font-medium text-gray-500">
                  {product.ratingCount.toLocaleString()} Ratings &amp; {reviews.length} Reviews
                </span>
                {product.isAssured && (
                  <span className="inline-flex items-center gap-1 rounded-sm bg-blue-50 px-2 py-0.5 text-xs font-bold text-kart-blue">
                    <ShieldCheck className="h-4 w-4" />
                    Kart Assured
                  </span>
                )}
              </div>
            </div>

            {/* Pricing */}
            <div>
              <span className="text-xs font-bold text-kart-green">Special price</span>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-3">
                <span className="text-3xl font-bold text-gray-900">
                  {formatPaiseToInr(activeVariant.sellingPricePaise)}
                </span>
                {activeVariant.mrpPaise > activeVariant.sellingPricePaise && (
                  <>
                    <span className="text-base text-gray-500 line-through">
                      {formatPaiseToInr(activeVariant.mrpPaise)}
                    </span>
                    <span className="text-base font-bold text-kart-green">
                      {activeVariant.discountPercent}% off
                    </span>
                  </>
                )}
              </div>
              {activeVariant.inStock ? (
                <p className="mt-1 text-xs font-medium text-gray-600">
                  {activeVariant.availableQty <= 5
                    ? `Hurry, only ${activeVariant.availableQty} left!`
                    : `In stock (${activeVariant.availableQty} available)`}
                </p>
              ) : (
                <p className="mt-1 text-xs font-bold text-red-600">Currently Out of Stock</p>
              )}
            </div>

            {/* Offers */}
            <div className="space-y-1.5">
              <h2 className="text-sm font-bold text-gray-800">Available offers</h2>
              <ul className="space-y-1.5 text-xs text-gray-800">
                {offers.map((offer, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Tag className="mt-0.5 h-3.5 w-3.5 shrink-0 text-kart-green" />
                    <span>
                      <strong>{offer.tag}:</strong> {offer.description}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Variant Selector */}
            <VariantSelector
              attributeOptions={attributeOptions}
              activeVariant={activeVariant}
              variants={variants}
            />

            {/* Pincode Checker */}
            <PincodeChecker variantId={activeVariant.variantId} />

            {/* Highlights */}
            {product.highlights.length > 0 && (
              <div className="flex flex-wrap gap-3 border-t border-gray-100 pt-4">
                <span className="w-24 shrink-0 text-xs font-semibold text-gray-500">
                  Highlights
                </span>
                <ul className="flex-1 list-disc space-y-1 pl-4 text-sm text-gray-800">
                  {product.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Seller */}
            <div className="flex flex-wrap items-center gap-3 border-t border-gray-100 pt-4 text-sm">
              <span className="w-24 shrink-0 text-xs font-semibold text-gray-500">Seller</span>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-kart-blue">
                  {activeVariant.seller.storeName}
                </span>
                <span className="rounded-full bg-kart-blue px-2 py-0.5 text-[11px] font-bold text-white">
                  {Number(activeVariant.seller.ratingAvg).toFixed(1)} ★
                </span>
              </div>
            </div>

            {/* Description */}
            <div className="flex flex-wrap gap-3 border-t border-gray-100 pt-4 text-sm">
              <span className="w-24 shrink-0 text-xs font-semibold text-gray-500">Description</span>
              <p className="flex-1 leading-relaxed text-gray-700">{product.description}</p>
            </div>

            {/* Specifications */}
            <SpecsTable specs={product.specs} />

            {/* Ratings & Reviews */}
            <ReviewsSection
              productId={product.id}
              ratingAvg={product.ratingAvg}
              ratingCount={product.ratingCount}
              initialReviews={reviews}
            />
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
