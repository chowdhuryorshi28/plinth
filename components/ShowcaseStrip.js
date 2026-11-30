"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "../lib/supabase/client";
import { storageUrl } from "../lib/portfolio";
import { Avatar, initials } from "./ui";

export default function ShowcaseStrip() {
  const supabase = createClient();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeSlide, setActiveSlide] = useState(0);
  const [desktopPage, setDesktopPage] = useState(0);
  const [desktopPaused, setDesktopPaused] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const sliderRef = useRef(null);
  const pauseTimerRef = useRef(null);

  useEffect(() => {
    supabase
      .rpc("get_showcase_top", {
        p_month: null,
        p_category: null,
        p_limit: 9,
        p_offset: 0,
      })
      .then(({ data, error }) => {
        if (!error && Array.isArray(data)) {
          const active = data.filter((d) => Number(d.weighted_votes || 0) > 0);
          setItems(active);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  /* Track active slide on mobile scroll */
  useEffect(() => {
    const el = sliderRef.current;
    if (!el) return;
    function onScroll() {
      if (el.clientWidth === 0) return;
      setActiveSlide(Math.round(el.scrollLeft / el.clientWidth));
    }
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [items.length]);

  /* Automatic slideshow for mobile — advances every 3.5s unless touched */
  useEffect(() => {
    if (items.length <= 1) return;

    const interval = setInterval(() => {
      if (isInteracting) return;
      const el = sliderRef.current;
      if (!el || el.clientWidth === 0) return;

      setActiveSlide((prev) => {
        const next = (prev + 1) % items.length;
        el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
        return next;
      });
    }, 3500);

    return () => clearInterval(interval);
  }, [items.length, isInteracting]);

  const desktopPages = [];
  for (let i = 0; i < items.length; i += 3) {
    desktopPages.push(items.slice(i, i + 3));
  }
  const desktopPageCount = desktopPages.length;

  /* Automatic slideshow for desktop — slides 3 at a time every 4.5s unless hovered */
  useEffect(() => {
    if (desktopPageCount <= 1 || desktopPaused) return;
    const interval = setInterval(() => {
      setDesktopPage((prev) => (prev + 1) % desktopPageCount);
    }, 4500);
    return () => clearInterval(interval);
  }, [desktopPageCount, desktopPaused]);

  const handleInteractionStart = () => {
    setIsInteracting(true);
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
  };

  const handleInteractionEnd = () => {
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    pauseTimerRef.current = setTimeout(() => {
      setIsInteracting(false);
    }, 4500);
  };

  function goTo(i) {
    const el = sliderRef.current;
    if (!el) return;
    handleInteractionStart();
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
    handleInteractionEnd();
  }

  if (loading || items.length === 0) return null;

  /* Shared card renderer */
  function Card({ item, index, mobile }) {
    const thumbUrl = item.thumb ? storageUrl(supabase, item.thumb) : "";
    const rank = Number(item.rank) || index + 1;
    const votes = Number(item.weighted_votes || 0);

    return (
      <Link
        href="/showcase"
        className={`group relative bg-surface border border-line rounded-[14px] overflow-hidden flex flex-col shadow-sm transition-all duration-200 ${
          mobile
            ? "hover:border-accent/50"
            : "hover:border-accent/50 hover:shadow-lg"
        }`}
      >
        {/* Cover — 16:9 */}
        <div className="relative aspect-video bg-paperdim overflow-hidden">
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={item.title}
              loading="lazy"
              className={`w-full h-full object-cover ${mobile ? "" : "group-hover:scale-[1.03] transition-transform duration-500"}`}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-inksoft text-[12px] font-mono">
              No preview
            </div>
          )}

          {/* Rank badge */}
          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-accent text-white font-mono text-[11px] font-bold shadow-lg">
            #{rank}
          </span>

          {/* Vote count */}
          {votes > 0 && (
            <span className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-sm text-white text-[11px] font-mono border border-white/15 shadow">
              ♥ {votes}
            </span>
          )}
        </div>

        {/* Info row */}
        <div className="px-4 py-3.5 flex items-center gap-3 min-w-0 bg-surface border-t border-line">
          <Avatar tag={initials(item.owner_name)} size={28} />
          <div className="min-w-0 flex-1">
            <p className="text-ink text-[13.5px] font-semibold leading-tight truncate group-hover:text-accent transition-colors">
              {item.title}
            </p>
            <p className="text-inksoft text-[12px] truncate mt-[3px]">
              {item.owner_name}
            </p>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <section className="bg-surface border-b border-line py-7 overflow-hidden">
      <div className="max-w-[1600px] mx-auto px-3 md:px-5">
        <div className="lg:flex lg:items-end lg:gap-0">
          {/* ── Left Callout: Brush Arrow + GET FEATURED EVERY MONTH (Desktop) ── */}
          <Link
            href="/showcase"
            className="hidden lg:flex shrink-0 w-[185px] xl:w-[205px] relative flex-col justify-end pb-0 -mr-1 group/callout select-none"
            aria-label="Get featured every month in Showcase"
          >
            {/* Dry-brush S-curve arrow pointing up-right toward the first card */}
            <svg
              viewBox="0 0 200 230"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full h-auto text-inksoft/45 group-hover/callout:text-accent/70 transition-colors duration-300"
              aria-hidden="true"
            >
              {/* Primary thick brush S-curve */}
              <path
                d="M12 222 C 44 202, 82 178, 76 156 C 70 136, 22 146, 20 118 C 18 82, 86 44, 184 22"
                stroke="currentColor"
                strokeWidth="10"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.65"
              />
              {/* Dry-brush bristle texture streaks along the curve */}
              <path
                d="M16 218 C 47 199, 84 176, 78 155 C 72 137, 25 144, 23 117 C 21 84, 88 46, 181 24"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                strokeOpacity="0.45"
              />
              <path
                d="M9 224 C 40 204, 79 180, 73 158 C 67 139, 19 148, 17 120 C 15 80, 84 42, 186 20"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray="18 6 9 4"
                strokeOpacity="0.35"
              />
              {/* Brush-stroke arrowhead */}
              <path
                d="M148 14 L188 21 L160 58"
                stroke="currentColor"
                strokeWidth="9.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.65"
              />
              <path
                d="M153 18 L185 22 L163 53"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeOpacity="0.4"
              />
            </svg>

            {/* Stacked Permanent Marker text at bottom-left, overlapping the lower S-curve */}
            <div
              className="absolute left-1 bottom-1 leading-[0.88] pointer-events-none"
              style={{ fontFamily: "'Permanent Marker', cursive" }}
            >
              <div className="text-[26px] xl:text-[29px] text-[#7C92C3] -rotate-3">
                GET
              </div>
              <div className="text-[26px] xl:text-[29px] text-ink pl-1">
                FEATURED
              </div>
              <div className="text-[26px] xl:text-[29px] text-[#7C92C3] pl-2 -rotate-2">
                EVERY
              </div>
              <div className="text-[27px] xl:text-[30px] text-ink pl-3">
                MONTH
              </div>
            </div>
          </Link>

          {/* ── Right: Section Header + Cards ── */}
          <div className="flex-1 min-w-0">
            {/* Section header */}
            <div className="flex items-center justify-between gap-4 mb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" aria-hidden="true" />
                <h2 className="font-semibold text-[15px] text-ink tracking-tight">
                  Top This Month
                </h2>
              </div>
              <Link
                href="/showcase"
                className="text-[12.5px] font-medium text-accent hover:opacity-70 transition-opacity shrink-0"
              >
                View all →
              </Link>
            </div>

        {/* ── MOBILE: full-width snap carousel (hidden on lg+) ── */}
        <div className="lg:hidden">
          <div
            ref={sliderRef}
            onTouchStart={handleInteractionStart}
            onTouchEnd={handleInteractionEnd}
            onMouseEnter={handleInteractionStart}
            onMouseLeave={handleInteractionEnd}
            className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-5 px-5 gap-4"
          >
            {items.map((item, index) => (
              <div
                key={item.item_id || item.id}
                className="snap-center shrink-0 w-[calc(100vw-48px)]"
              >
                <Card item={item} index={index} mobile={true} />
              </div>
            ))}
          </div>

          {/* Dot indicators */}
          {items.length > 1 && (
            <div className="flex justify-center gap-1.5 mt-4">
              {items.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={`Slide ${i + 1}`}
                  className={`rounded-full transition-all duration-200 ${
                    i === activeSlide
                      ? "w-5 h-1.5 bg-accent"
                      : "w-1.5 h-1.5 bg-line hover:bg-inksoft"
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* ── DESKTOP: 3 cards at a time, sliding 3 at a time (lg+) ── */}
        <div
          className="hidden lg:block relative"
          onMouseEnter={() => setDesktopPaused(true)}
          onMouseLeave={() => setDesktopPaused(false)}
        >
          <div className="overflow-hidden">
            <div
              className="flex transition-transform duration-500 ease-out"
              style={{ transform: `translateX(-${desktopPage * 100}%)` }}
            >
              {desktopPages.map((group, pageIdx) => (
                <div
                  key={pageIdx}
                  className="w-full shrink-0 grid grid-cols-3 gap-3"
                >
                  {group.map((item, idx) => (
                    <Card
                      key={item.item_id || item.id}
                      item={item}
                      index={pageIdx * 3 + idx}
                      mobile={false}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>

          {desktopPageCount > 1 && (
            <>
              <button
                type="button"
                onClick={() => setDesktopPage((p) => (p - 1 + desktopPageCount) % desktopPageCount)}
                aria-label="Previous 3 showcases"
                className="absolute -left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-surface/95 border border-line text-ink shadow-md flex items-center justify-center hover:border-accent hover:text-accent transition-colors z-10"
              >
                &lsaquo;
              </button>
              <button
                type="button"
                onClick={() => setDesktopPage((p) => (p + 1) % desktopPageCount)}
                aria-label="Next 3 showcases"
                className="absolute -right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-surface/95 border border-line text-ink shadow-md flex items-center justify-center hover:border-accent hover:text-accent transition-colors z-10"
              >
                &rsaquo;
              </button>

              <div className="flex justify-center gap-1.5 mt-4">
                {desktopPages.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setDesktopPage(i)}
                    aria-label={`Showcase page ${i + 1}`}
                    className={`rounded-full transition-all duration-200 ${
                      i === desktopPage
                        ? "w-5 h-1.5 bg-accent"
                        : "w-1.5 h-1.5 bg-line hover:bg-inksoft"
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

          </div>
        </div>
      </div>
    </section>
  );
}
