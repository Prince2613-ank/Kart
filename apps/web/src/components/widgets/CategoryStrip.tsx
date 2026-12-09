import { Headphones, Laptop, Shirt, Smartphone, Sparkles, Tv } from "lucide-react";
import Link from "next/link";

interface CategoryItem {
  name: string;
  slug: string;
  imageUrl?: string | null;
}

function CategoryIcon({ slug }: { slug: string }) {
  switch (slug) {
    case "mobiles":
      return <Smartphone className="h-6 w-6 text-kart-blue" />;
    case "laptops":
      return <Laptop className="h-6 w-6 text-kart-blue" />;
    case "electronics":
      return <Headphones className="h-6 w-6 text-kart-blue" />;
    case "fashion":
      return <Shirt className="h-6 w-6 text-kart-blue" />;
    case "appliances":
      return <Tv className="h-6 w-6 text-kart-blue" />;
    default:
      return <Sparkles className="h-6 w-6 text-kart-blue" />;
  }
}

export function CategoryStrip({ categories }: { categories: CategoryItem[] }) {
  return (
    <section className="rounded-sm border border-gray-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex items-center justify-between gap-4 overflow-x-auto">
        {categories.map((cat) => (
          <Link
            key={cat.slug}
            href={`/search?category=${encodeURIComponent(cat.slug)}`}
            className="group flex min-w-[100px] flex-col items-center gap-1.5 rounded-sm px-3 py-1.5 text-center transition hover:bg-blue-50/70"
          >
            {cat.imageUrl ? (
              <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 transition-transform group-hover:scale-105">
                <img src={cat.imageUrl} alt={cat.name} className="h-full w-full object-contain" />
              </div>
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-50">
                <CategoryIcon slug={cat.slug} />
              </div>
            )}
            <span className="text-xs font-semibold text-gray-800 group-hover:text-kart-blue">
              {cat.name}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
