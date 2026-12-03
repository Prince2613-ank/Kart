import type { ProductCardSummary } from "@kart/shared";
import Link from "next/link";
import { ProductTile } from "./ProductTile";

interface DealsRowProps {
  title: string;
  viewAllHref?: string;
  products: ProductCardSummary[];
}

export function DealsRow({ title, viewAllHref, products }: DealsRowProps) {
  return (
    <section className="rounded-sm border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3.5">
        <h2 className="text-lg font-bold text-gray-900">{title}</h2>
        <Link
          href={viewAllHref ?? "/search"}
          className="rounded-sm bg-kart-blue px-4 py-1.5 text-xs font-bold uppercase text-white hover:opacity-95"
        >
          View All
        </Link>
      </div>

      <div className="grid grid-flow-col auto-cols-[210px] gap-3 overflow-x-auto p-4 sm:auto-cols-[225px]">
        {products.map((product) => (
          <ProductTile key={product.variantId} product={product} />
        ))}
      </div>
    </section>
  );
}
