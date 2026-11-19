"use client";
import { useEffect, useRef, useState } from "react";
import { getPages, storageUrl, isPdfItem } from "../lib/portfolio";
import Link from "next/link";

export default function PortfolioViewer({ item, owner, supabase, onClose, voteButton }) {
  const [fullItem, setFullItem] = useState(item);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [current, setCurrent] = useState(0);
  const modalRef = useRef(null);
  const scrollRef = useRef(null);
  const refs = useRef([]);

  /* ── Lock body scroll ── */
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  /* ── Auto-fetch full item if only partial data was passed ── */
  useEffect(() => {
    const targetId = item?.item_id || item?.id;
    if (!targetId || !supabase) return;
    if (item.image_paths && item.image_paths.length > 0) return;
    if (item.pdf_path) return;
    let stale = false;
    setLoadingDetails(true);
    supabase
      .from("portfolio_items")
      .select("*")
      .eq("id", targetId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!stale && data && !error) setFullItem((prev) => ({ ...prev, ...data }));
      })
      .finally(() => { if (!stale) setLoadingDetails(false); });
    return () => { stale = true; };
  }, [item?.item_id, item?.id, supabase]);

  const isPdf = isPdfItem(fullItem);
  const pages = isPdf ? [] : getPages(fullItem);
  const pdfUrl = isPdf ? storageUrl(supabase, fullItem?.pdf_path || fullItem?.image_path) : "";

  const goTo = (index) => {
    const el = refs.current[index];
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* ── Keyboard navigation ── */
  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") {
        onClose?.();
      } else if (!isPdf && (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "PageDown")) {
        e.preventDefault();
        goTo(Math.min(current + 1, pages.length - 1));
      } else if (!isPdf && (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "PageUp")) {
        e.preventDefault();
        goTo(Math.max(current - 1, 0));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, pages.length, isPdf]);

  /* ── IntersectionObserver: track active page ── */
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || typeof IntersectionObserver === "undefined" || isPdf) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setCurrent(Number(e.target.dataset.index));
        });
      },
      { root, threshold: 0.5 }
    );
    refs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [pages.length, isPdf]);

  /* ── Close on backdrop click ── */
  const handleBackdropClick = (e) => {
    if (modalRef.current && !modalRef.current.contains(e.target)) onClose?.();
  };

  /* Cover thumb */
  const coverThumb =
    fullItem?.thumb
      ? storageUrl(supabase, fullItem.thumb)
      : pages[0]?.thumb
      ? storageUrl(supabase, pages[0].thumb)
      : pages[0]?.path
      ? storageUrl(supabase, pages[0].path)
      : null;

  return (
    <div
      onClick={handleBackdropClick}
      className="fixed inset-0 z-[100] flex items-center justify-center animate-in fade-in duration-200 select-none"
      style={{ background: "rgba(6,5,3,0.82)" }}
      role="dialog"
      aria-modal="true"
      aria-label={fullItem?.title || "Portfolio viewer"}
    >
      {/* Heavy frosted backdrop */}
      <div className="absolute inset-0 backdrop-blur-2xl pointer-events-none" />

      {/*
        Modal shell
        Mobile:  full viewport
        sm:      96vw × 96vh, rounded
        md+:     16:9, 84vw, side gaps show blurred backdrop
      */}
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className={[
          "relative z-10 flex flex-col overflow-hidden",
          "bg-[#141310] shadow-[0_40px_100px_rgba(0,0,0,0.9)]",
          "border border-white/[0.1]",
          /* Mobile */
          "w-screen h-screen rounded-none",
          /* sm */
          "sm:w-[96vw] sm:h-[96vh] sm:rounded-[16px]",
          /* Desktop — 16:9 with generous side margins */
          "md:w-[84vw] md:max-w-[1480px] md:h-auto md:aspect-video md:rounded-[18px]",
        ].join(" ")}
      >

        {/* ═══════════════════════════════════
            HEADER BAR
            ─── high-contrast white text ───
            ═══════════════════════════════════ */}
        <header className="shrink-0 flex items-center gap-3 px-4 sm:px-6 py-3 md:py-4 min-h-[54px] md:min-h-[70px] bg-black/60 border-b border-white/[0.12] backdrop-blur-sm">

          {/* Cover thumb */}
          {coverThumb && (
            <div className="shrink-0 w-9 h-9 md:w-11 md:h-11 rounded-[7px] overflow-hidden border border-white/20 bg-white/5">
              <img src={coverThumb} alt="" className="w-full h-full object-cover" />
            </div>
          )}

          {/* Title + meta */}
          <div className="flex-1 min-w-0 flex flex-col justify-center gap-[4px] md:gap-[6px] overflow-hidden">
            {/* Row 1: title + PDF badge */}
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-white font-semibold text-[14px] md:text-[16px] leading-tight truncate">
                {fullItem?.title}
              </h2>
              {isPdf && (
                <span className="shrink-0 px-1.5 py-[2px] rounded bg-accent text-white font-mono text-[9px] font-bold tracking-wider uppercase">
                  PDF
                </span>
              )}
            </div>
            {/* Row 2: author · category · date */}
            <div className="flex items-center gap-2 text-[11.5px] md:text-[12px] min-w-0 overflow-hidden">
              {owner?.name && (
                <Link
                  href={`/agents/${owner.id}`}
                  onClick={onClose}
                  className="text-white/90 hover:text-accent font-medium transition-colors truncate shrink-0 max-w-[140px]"
                >
                  {owner.name}
                </Link>
              )}
              {fullItem?.category && (
                <>
                  <span className="text-white/30 shrink-0">·</span>
                  <span className="shrink-0 px-1.5 py-[1px] rounded-full bg-white/15 text-white/80 text-[9.5px] font-mono border border-white/10">
                    {fullItem.category}
                  </span>
                </>
              )}
              {fullItem?.project_date && (
                <>
                  <span className="text-white/30 shrink-0">·</span>
                  <span className="text-white/60 font-mono shrink-0">
                    {new Date(fullItem.project_date).toLocaleDateString([], { month: "short", year: "numeric" })}
                  </span>
                </>
              )}
              {fullItem?.description && (
                <span className="hidden lg:block text-white/50 truncate max-w-[300px] xl:max-w-[480px]">
                  · {fullItem.description}
                </span>
              )}
            </div>
          </div>

          {/* Right: page counter · vote · close */}
          <div className="flex items-center gap-2.5 shrink-0">
            {!isPdf && pages.length > 1 && (
              <span className="text-white/50 text-[11px] font-mono tabular-nums hidden sm:inline">
                {current + 1}/{pages.length}
              </span>
            )}
            {voteButton}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/22 text-white text-[14px] flex items-center justify-center transition-colors border border-white/10"
            >
              ✕
            </button>
          </div>
        </header>

        {/* ═══════════════════════════════════
            CANVAS — full width, no sidebar
            ═══════════════════════════════════ */}
        <div className="flex-1 min-h-0 relative overflow-hidden">

          {/* ── PDF Mode ── */}
          {isPdf && (
            <div className="w-full h-full flex flex-col bg-[#0d0c09]">

              {/* Slim top bar: download links — hidden on mobile to save space */}
              <div className="hidden sm:flex shrink-0 items-center justify-end gap-5 px-5 py-2 border-b border-white/[0.08] bg-black/30">
                {pdfUrl && (
                  <>
                    <a href={pdfUrl} download target="_blank" rel="noopener noreferrer"
                      className="text-[12px] text-white/55 hover:text-white transition-colors">
                      Download ↓
                    </a>
                    <a href={pdfUrl} target="_blank" rel="noopener noreferrer"
                      className="text-[12px] text-white/55 hover:text-white transition-colors">
                      Open in browser ↗
                    </a>
                  </>
                )}
              </div>

              {/* Mobile: download link as overlay button */}
              {pdfUrl && (
                <div className="sm:hidden absolute top-2 right-2 z-10 flex gap-2">
                  <a href={pdfUrl} download target="_blank" rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-[8px] bg-black/70 backdrop-blur-sm text-white text-[11px] font-medium border border-white/15">
                    Download ↓
                  </a>
                  <a href={pdfUrl} target="_blank" rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-[8px] bg-black/70 backdrop-blur-sm text-white text-[11px] font-medium border border-white/15">
                    ↗
                  </a>
                </div>
              )}

              {/* PDF iframe — takes all remaining height */}
              <div className="flex-1 min-h-0 w-full overflow-hidden bg-white">
                {pdfUrl ? (
                  <iframe
                    src={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=1`}
                    className="w-full h-full border-0 block"
                    style={{ minHeight: 0 }}
                    title={fullItem?.title || "PDF Document"}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-black/30 text-[13px]">
                    {loadingDetails ? "Loading…" : "Document unavailable"}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── Image Gallery Mode ── */}
          {!isPdf && (
            <>
              <div ref={scrollRef} className="w-full h-full overflow-y-auto bg-[#0d0c09]">
                {loadingDetails && pages.length === 0 && (
                  <div className="py-24 text-center text-white/30 text-[13px]">Loading…</div>
                )}
                {!loadingDetails && pages.length === 0 && (
                  <div className="py-24 text-center text-white/30 text-[13px]">No images in this portfolio.</div>
                )}

                {pages.map((p, i) => (
                  <div
                    key={p.path + i}
                    ref={(el) => { refs.current[i] = el; }}
                    data-index={i}
                  >
                    <img
                      src={storageUrl(supabase, p.path)}
                      alt={`${fullItem?.title || "Portfolio"}, page ${i + 1}`}
                      loading={i < 2 ? "eager" : "lazy"}
                      draggable={false}
                      className="block w-full h-auto"
                    />
                  </div>
                ))}

                {/* Mobile-only description at bottom */}
                {fullItem?.description && (
                  <div className="sm:hidden px-5 py-4 border-t border-white/[0.08]">
                    <p className="text-white/60 text-[12.5px] leading-relaxed whitespace-pre-line border-l-2 border-accent/40 pl-3">
                      {fullItem.description}
                    </p>
                  </div>
                )}
              </div>

              {/* Prev / Next arrows */}
              {pages.length > 1 && (
                <>
                  {current > 0 && (
                    <button type="button" onClick={() => goTo(current - 1)} aria-label="Previous page"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white text-[20px] flex items-center justify-center transition-colors z-10 border border-white/15 backdrop-blur-sm">
                      ‹
                    </button>
                  )}
                  {current < pages.length - 1 && (
                    <button type="button" onClick={() => goTo(current + 1)} aria-label="Next page"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white text-[20px] flex items-center justify-center transition-colors z-10 border border-white/15 backdrop-blur-sm">
                      ›
                    </button>
                  )}
                  {/* Page dots */}
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
                    {pages.map((_, i) => (
                      <button key={i} type="button" onClick={() => goTo(i)} aria-label={`Page ${i + 1}`}
                        className={`rounded-full transition-all ${i === current ? "w-4 h-1.5 bg-accent" : "w-1.5 h-1.5 bg-white/30 hover:bg-white/60"}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
