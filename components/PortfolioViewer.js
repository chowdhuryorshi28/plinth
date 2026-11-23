"use client";
import { useEffect, useRef, useState } from "react";
import { getPages, storageUrl, isPdfItem } from "../lib/portfolio";
import Link from "next/link";

export default function PortfolioViewer({ item, owner, supabase, onClose, voteButton }) {
  const [fullItem, setFullItem] = useState(item);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [current, setCurrent] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const [useGoogleViewer, setUseGoogleViewer] = useState(false);
  const modalRef = useRef(null);
  const scrollRef = useRef(null);
  const refs = useRef([]);

  /* Detect mobile device to use Google Docs PDF engine by default for inline viewing */
  useEffect(() => {
    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    const mobileDetected =
      /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) ||
      (typeof window !== "undefined" && window.innerWidth < 768);
    setIsMobile(mobileDetected);
    if (mobileDetected) {
      setUseGoogleViewer(true);
    }
  }, []);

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
      className="fixed inset-0 z-[100] flex items-center justify-center sm:p-3 md:p-6 animate-in fade-in duration-200 select-none"
      style={{ background: "rgba(6,5,3,0.85)" }}
      role="dialog"
      aria-modal="true"
      aria-label={fullItem?.title || "Portfolio viewer"}
    >
      {/* Heavy frosted backdrop */}
      <div className="absolute inset-0 backdrop-blur-2xl pointer-events-none" />

      {/*
        Modal shell
        Mobile:  exact viewport bounds (100dvh) without overflow clipping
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
          /* Mobile: exact viewport height, no clipping */
          "w-full h-full max-h-[100dvh] rounded-none",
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
        <header className="shrink-0 flex items-center gap-3 px-3.5 sm:px-6 py-2.5 sm:py-3 md:py-4 min-h-[58px] md:min-h-[70px] bg-black/70 border-b border-white/[0.12] backdrop-blur-sm">

          {/* Cover thumb */}
          {coverThumb && (
            <div className="shrink-0 w-9 h-9 md:w-11 md:h-11 rounded-[7px] overflow-hidden border border-white/20 bg-white/5">
              <img src={coverThumb} alt="" className="w-full h-full object-cover" />
            </div>
          )}

          {/* Title + meta */}
          <div className="flex-1 min-w-0 flex flex-col justify-center gap-[3px] md:gap-[6px] overflow-hidden">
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
            {/* Row 2: author · category · date · description */}
            <div className="flex items-center gap-2 text-[12px] md:text-[13px] min-w-0 overflow-hidden">
              {owner?.name && (
                <Link
                  href={`/agents/${owner.id}`}
                  onClick={onClose}
                  className="text-white hover:text-accent font-medium transition-colors truncate shrink-0 max-w-[150px]"
                >
                  {owner.name}
                </Link>
              )}
              {fullItem?.category && (
                <>
                  <span className="text-white/50 shrink-0">·</span>
                  <span className="shrink-0 px-2 py-[1.5px] rounded-full bg-white/15 text-white font-medium text-[10px] font-mono border border-white/20">
                    {fullItem.category}
                  </span>
                </>
              )}
              {fullItem?.project_date && (
                <>
                  <span className="text-white/50 shrink-0">·</span>
                  <span className="text-neutral-200 font-mono shrink-0 font-medium">
                    {new Date(fullItem.project_date).toLocaleDateString([], { month: "short", year: "numeric" })}
                  </span>
                </>
              )}
              {fullItem?.description && (
                <span className="hidden lg:block text-neutral-200 truncate max-w-[340px] xl:max-w-[540px]">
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
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/22 text-white text-[14px] flex items-center justify-center transition-colors border border-white/10 shrink-0"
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
            <div className="w-full h-full flex flex-col bg-[#0d0c09] relative">

              {/* PDF Action Bar */}
              <div className="shrink-0 flex items-center justify-between gap-3 px-3.5 sm:px-5 py-2 border-b border-white/[0.08] bg-black/40">
                <div className="flex items-center gap-2 text-[11px] sm:text-[12px] text-white/70 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-accent animate-pulse shrink-0"></span>
                  <span className="truncate">{useGoogleViewer ? "Google PDF Engine" : "Native PDF Viewer"}</span>
                  {isMobile && (
                    <button
                      type="button"
                      onClick={() => setUseGoogleViewer((v) => !v)}
                      className="ml-1 text-[10px] px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/90 transition-colors shrink-0"
                    >
                      {useGoogleViewer ? "Try Direct" : "Try Google"}
                    </button>
                  )}
                </div>

                {pdfUrl && (
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={pdfUrl}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] sm:text-[12px] text-white/70 hover:text-white transition-colors flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20"
                    >
                      <span>Download</span>
                      <span className="text-[10px]">↓</span>
                    </a>
                    <a
                      href={pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] sm:text-[12px] text-accent hover:underline transition-colors flex items-center gap-1 font-medium px-2.5 py-1 rounded bg-accent/15 hover:bg-accent/25"
                    >
                      <span>Open tab</span>
                      <span className="text-[10px]">↗</span>
                    </a>
                  </div>
                )}
              </div>

              {/* PDF iframe */}
              <div className="flex-1 min-h-0 w-full overflow-hidden bg-white relative">
                {pdfUrl ? (
                  <iframe
                    key={useGoogleViewer ? "google-pdf" : "native-pdf"}
                    src={
                      useGoogleViewer
                        ? `https://docs.google.com/viewer?url=${encodeURIComponent(pdfUrl)}&embedded=true`
                        : `${pdfUrl}#toolbar=0&navpanes=0&scrollbar=1`
                    }
                    className="w-full h-full border-0 block"
                    style={{ minHeight: "100%" }}
                    title={fullItem?.title || "PDF Document"}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-black/30 text-[13px]">
                    {loadingDetails ? "Loading document…" : "Document unavailable"}
                  </div>
                )}
              </div>

              {/* Full Text below PDF */}
              {fullItem?.description && (
                <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-white/10 bg-black/85 backdrop-blur-md max-h-40 overflow-y-auto">
                  <div className="max-w-3xl mx-auto">
                    <p className="text-accent text-[11px] font-mono uppercase font-bold tracking-wider mb-1">
                      Project Description
                    </p>
                    <p className="text-neutral-100 text-[12.5px] sm:text-[13.5px] leading-relaxed whitespace-pre-line font-normal">
                      {fullItem.description}
                    </p>
                  </div>
                </div>
              )}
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

                {/* ── Full Text & Project Description (Below Last Page) ── */}
                {fullItem?.description && (
                  <div className="w-full px-5 sm:px-8 md:px-12 py-8 md:py-12 border-t border-white/[0.12] bg-[#12110e]">
                    <div className="max-w-3xl mx-auto space-y-4">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="px-2.5 py-1 rounded bg-accent/20 border border-accent/40 text-accent font-mono text-[11px] font-bold uppercase tracking-wider">
                          Project Description
                        </span>
                        {fullItem?.category && (
                          <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/80 font-mono text-[11px] border border-white/10">
                            {fullItem.category}
                          </span>
                        )}
                        {fullItem?.project_date && (
                          <span className="text-white/60 font-mono text-[11.5px]">
                            {new Date(fullItem.project_date).toLocaleDateString([], { month: "long", year: "numeric" })}
                          </span>
                        )}
                      </div>

                      <h3 className="text-white font-display font-bold text-[18px] sm:text-[22px] leading-tight">
                        {fullItem.title}
                      </h3>

                      {owner?.name && (
                        <div className="flex items-center gap-2 text-white/70 text-[13px]">
                          <span>Designed by</span>
                          <Link
                            href={`/agents/${owner.id}`}
                            onClick={onClose}
                            className="text-white font-medium hover:text-accent underline transition-colors"
                          >
                            {owner.name}
                          </Link>
                        </div>
                      )}

                      <div className="border-t border-white/10 pt-4">
                        <p className="text-neutral-100 text-[13.5px] sm:text-[15px] leading-relaxed whitespace-pre-line font-normal selection:bg-accent selection:text-white">
                          {fullItem.description}
                        </p>
                      </div>
                    </div>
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
