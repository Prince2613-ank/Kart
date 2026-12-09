import type { ProductVariantDetail } from "@kart/shared";
import Link from "next/link";

interface VariantSelectorProps {
  attributeOptions: Record<string, string[]>;
  activeVariant: ProductVariantDetail;
  variants: ProductVariantDetail[];
}

export function VariantSelector({
  attributeOptions,
  activeVariant,
  variants,
}: VariantSelectorProps) {
  const entries = Object.entries(attributeOptions);
  if (entries.length === 0) return null;

  function findTargetVariant(attrKey: string, attrVal: string): ProductVariantDetail | undefined {
    const desired = { ...activeVariant.attributes, [attrKey]: attrVal };
    // Exact match first, fallback to first variant having attrKey === attrVal
    return (
      variants.find((v) => Object.entries(desired).every(([k, val]) => v.attributes[k] === val)) ??
      variants.find((v) => v.attributes[attrKey] === attrVal)
    );
  }

  return (
    <div className="space-y-3 border-t border-gray-100 pt-4">
      {entries.map(([attrKey, values]) => (
        <div key={attrKey} className="flex flex-wrap items-center gap-3">
          <span className="w-24 shrink-0 text-xs font-semibold text-gray-500">{attrKey}</span>
          <div className="flex flex-wrap gap-2">
            {values.map((val) => {
              const isSelected = activeVariant.attributes[attrKey] === val;
              const target = findTargetVariant(attrKey, val);
              if (!target) return null;

              return (
                <Link
                  key={val}
                  href={`/p/${target.slug}`}
                  className={`rounded-sm border px-3 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? "border-kart-blue bg-blue-50 text-kart-blue"
                      : "border-gray-300 bg-white text-gray-800 hover:border-kart-blue"
                  }`}
                >
                  {val}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
