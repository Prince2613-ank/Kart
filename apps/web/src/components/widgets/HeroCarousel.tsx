"use client";

import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

interface BannerItem {
  title: string;
  subtitle: string;
  href: string;
  bg: string;
  imageUrl?: string | null;
  ctaText?: string;
}

export function HeroCarousel({ banners }: { banners: BannerItem[] }) {
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setSelectedIndex(emblaApi.selectedScrollSnap());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    onSelect();
    emblaApi.on("select", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi, onSelect]);

  useEffect(() => {
    if (!emblaApi || banners.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      emblaApi.scrollNext();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [banners.length, emblaApi, paused]);

  if (banners.length === 0) return null;

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden rounded-sm shadow-sm"
    >
      <div ref={emblaRef} className="overflow-hidden">
        <div className="flex">
          {banners.map((banner, idx) => (
            <Link
              key={`${banner.title}-${idx}`}
              href={banner.href}
              style={{ backgroundColor: banner.bg || "#2874F0" }}
              className="block min-w-0 flex-[0_0_100%] text-white"
            >
              {banner.imageUrl ? (
                <div className="relative h-48 w-full overflow-hidden sm:h-64 md:h-72">
                  <img
                    src={banner.imageUrl}
                    alt={banner.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="px-8 py-12 sm:px-14 sm:py-16">
                  <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <span className="inline-block rounded-sm bg-kart-yellow px-2 py-0.5 text-[11px] font-bold uppercase text-gray-900">
                        Big Saving Days
                      </span>
                      <h2 className="mt-2 text-2xl font-bold sm:text-4xl">{banner.title}</h2>
                      <p className="mt-1.5 text-sm text-blue-100 sm:text-base">{banner.subtitle}</p>
                    </div>
                    <span className="shrink-0 rounded-sm bg-white px-6 py-2.5 text-sm font-bold text-kart-blue shadow-sm hover:bg-gray-100">
                      {banner.ctaText ?? "Shop Now"}
                    </span>
                  </div>
                </div>
              )}
            </Link>
          ))}
        </div>
      </div>

      {banners.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => emblaApi?.scrollPrev()}
            aria-label="Previous slide"
            className="absolute left-0 top-1/2 -translate-y-1/2 rounded-r-sm bg-white/90 px-2 py-5 text-gray-800 shadow hover:bg-white"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => emblaApi?.scrollNext()}
            aria-label="Next slide"
            className="absolute right-0 top-1/2 -translate-y-1/2 rounded-l-sm bg-white/90 px-2 py-5 text-gray-800 shadow hover:bg-white"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
            {banners.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Go to slide ${idx + 1}`}
                onClick={() => emblaApi?.scrollTo(idx)}
                className={`h-2 rounded-full transition-all ${
                  selectedIndex === idx ? "w-5 bg-white" : "w-2 bg-white/50"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
