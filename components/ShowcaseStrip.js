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
  const [isInteracting, setIsInteracting] = useState(false);
  const sliderRef = useRef(null);
  const pauseTimerRef = useRef(null);

  useEffect(() => {
    supabase
      .rpc("get_showcase_top", {
        p_month: null,
        p_category: null,
        p_limit: 5,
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
    <section className="bg-surface border-b border-line py-8 overflow-hidden">
      <div className="max-w-[1400px] mx-auto px-5 md:px-8">

        {/* Section header */}
        <div className="flex items-center justify-between gap-4 mb-6">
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

        {/* ── DESKTOP: 3-col grid (lg+) ── */}
        <div className="hidden lg:grid grid-cols-3 gap-5">
          {items.map((item, index) => (
            <Card key={item.item_id || item.id} item={item} index={index} mobile={false} />
          ))}
        </div>

      </div>
    </section>
  );
}
