import type { PagePayload, PageWidget } from "@kart/shared";
import { AppError } from "../../common/errors/AppError.js";
import { valkey } from "../../lib/clients.js";
import { pagesRepository } from "./pages.repository.js";

const PAGE_CACHE_TTL_SECONDS = 60;

export const pagesService = {
  async getPageBySlug(slug: string): Promise<{ payload: PagePayload; cacheHit: boolean }> {
    const cacheKey = `page:${slug}`;
    if (valkey.status === "wait") await valkey.connect();

    const cached = await valkey.get(cacheKey);
    if (cached) {
      return {
        payload: JSON.parse(cached) as PagePayload,
        cacheHit: true,
      };
    }

    const rawWidgets = await pagesRepository.findActiveWidgetsBySlug(slug);
    if (rawWidgets.length === 0) {
      throw AppError.notFound(`Page '${slug}' not found`);
    }

    const widgets: PageWidget[] = [];

    for (const row of rawWidgets) {
      const cfg = row.config ?? {};

      switch (row.widgetType) {
        case "CATEGORY_STRIP": {
          const configuredCats = Array.isArray(cfg.categories) ? cfg.categories : null;
          const cats = configuredCats
            ? (configuredCats as Array<{ name: string; slug: string; imageUrl?: string | null }>)
            : await pagesRepository.findTopCategories();

          widgets.push({
            id: row.id,
            position: row.position,
            widgetType: "CATEGORY_STRIP",
            title: row.title,
            data: { categories: cats },
          });
          break;
        }

        case "HERO_CAROUSEL": {
          const banners = Array.isArray(cfg.banners)
            ? (cfg.banners as Array<{
                title: string;
                subtitle: string;
                href: string;
                bg: string;
                ctaText?: string;
              }>)
            : [];

          widgets.push({
            id: row.id,
            position: row.position,
            widgetType: "HERO_CAROUSEL",
            title: row.title,
            data: { banners },
          });
          break;
        }

        case "DEALS_ROW":
        case "GRID_4X4": {
          const categorySlugs = Array.isArray(cfg.categorySlugs)
            ? (cfg.categorySlugs as string[])
            : [];
          const limit = typeof cfg.limit === "number" && cfg.limit > 0 ? cfg.limit : 6;
          const viewAllHref = typeof cfg.viewAllHref === "string" ? cfg.viewAllHref : "/search";
          const products = await pagesRepository.findProductCards(categorySlugs, limit);

          widgets.push({
            id: row.id,
            position: row.position,
            widgetType: row.widgetType,
            title: row.title,
            data: {
              viewAllHref,
              products,
            },
          });
          break;
        }

        case "BANK_OFFER_STRIP": {
          widgets.push({
            id: row.id,
            position: row.position,
            widgetType: "BANK_OFFER_STRIP",
            title: row.title,
            data: {
              text:
                typeof cfg.text === "string"
                  ? cfg.text
                  : "10% Instant Discount on Partner Bank Credit Cards",
              badge: typeof cfg.badge === "string" ? cfg.badge : "BANK OFFER",
            },
          });
          break;
        }
      }
    }

    const payload: PagePayload = {
      pageSlug: slug,
      generatedAt: new Date().toISOString(),
      widgets,
    };

    await valkey.set(cacheKey, JSON.stringify(payload), "EX", PAGE_CACHE_TTL_SECONDS);

    return { payload, cacheHit: false };
  },

  async invalidatePageCache(slug: string): Promise<void> {
    if (valkey.status === "wait") await valkey.connect();
    await valkey.del(`page:${slug}`);
  },
};
