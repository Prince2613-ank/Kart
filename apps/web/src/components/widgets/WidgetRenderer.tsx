import type { PageWidget } from "@kart/shared";
import { BankOfferStrip } from "./BankOfferStrip";
import { CategoryStrip } from "./CategoryStrip";
import { DealsRow } from "./DealsRow";
import { GridFourByFour } from "./GridFourByFour";
import { HeroCarousel } from "./HeroCarousel";

export function WidgetRenderer({ widgets }: { widgets: PageWidget[] }) {
  return (
    <div className="space-y-4">
      {widgets.map((widget) => {
        switch (widget.widgetType) {
          case "CATEGORY_STRIP":
            return <CategoryStrip key={widget.id} categories={widget.data.categories} />;
          case "HERO_CAROUSEL":
            return <HeroCarousel key={widget.id} banners={widget.data.banners} />;
          case "DEALS_ROW":
            return (
              <DealsRow
                key={widget.id}
                title={widget.title}
                viewAllHref={widget.data.viewAllHref}
                products={widget.data.products}
              />
            );
          case "GRID_4X4":
            return (
              <GridFourByFour
                key={widget.id}
                title={widget.title}
                viewAllHref={widget.data.viewAllHref}
                products={widget.data.products}
              />
            );
          case "BANK_OFFER_STRIP":
            return (
              <BankOfferStrip key={widget.id} text={widget.data.text} badge={widget.data.badge} />
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
