"use client";
import { useEffect, useRef, useState } from "react";
import { getPages, storageUrl } from "../lib/portfolio";

export default function PortfolioViewer({ item, owner, supabase, onClose, voteButton }) {
  const pages = getPages(item);
  const [current, setCurrent] = useState(0);
  const [zoomed, setZoomed] = useState({});
  const refs = useRef([]);
  const scrollRef = useRef(null);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);

  const goTo = (index) => {
    const el = refs.current[index];
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        goTo(Math.min(current + 1, pages.length - 1));
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        goTo(Math.max(current - 1, 0));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, pages.length]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setCurrent(Number(entry.target.dataset.index));
        });
      },
      { root, threshold: 0.5 }
    );
    refs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [pages.length]);

  const toggleZoom = (index) => setZoomed((cur) => ({ ...cur, [index]: !cur[index] }));

  return (
    <div className="fixed inset-0 z-[100] bg-[#0b0a07] flex flex-col" role="dialog" aria-modal="true" aria-label={item.title}>
      <div className="shrink-0 h-14 px-4 md:px-6 flex items-center justify-between gap-4 border-b border-white/10">
        <div className="min-w-0 flex items-center gap-3">
          <span className="text-white font-semibold text-[15px] truncate">{item.title}</span>
          {owner?.name && <span className="hidden sm:inline text-white/50 text-[13px] truncate">by {owner.name}</span>}
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {voteButton}
          <span className="text-white/60 text-[13px] font-mono">{pages.length ? current + 1 : 0} / {pages.length}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close portfolio"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white text-[16px] flex items-center justify-center"
          >
            &#10005;
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex">
        <div className="hidden md:block w-[136px] shrink-0 overflow-y-auto no-scrollbar border-r border-white/10 p-3 space-y-3">
          {pages.map((p, i) => (
            <button
              key={p.path + i}
              type="button"
              onClick={() => goTo(i)}
              aria-label={"Go to page " + (i + 1)}
              className={`block w-full rounded-[3px] overflow-hidden border transition-opacity ${i === current ? "border-white" : "border-white/15 opacity-60 hover:opacity-100"}`}
            >
              <img src={storageUrl(supabase, p.thumb)} alt="" loading="lazy" className="w-full aspect-[420/297] object-cover block" />
            </button>
          ))}
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto scroll-smooth">
          <div className="max-w-[1500px] mx-auto px-3 md:px-10 py-8">
            <div className="mb-8 max-w-3xl">
              <h2 className="text-white font-extrabold text-[28px] md:text-[34px] leading-tight">{item.title}</h2>
              <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mt-3 text-[13px] text-white/60">
                {owner?.name && (
                  <a href={"/agents/" + owner.id} className="text-white hover:underline">{owner.name}</a>
                )}
                {item.category && <span>{item.category}</span>}
                {item.project_date && <span>{new Date(item.project_date).toLocaleDateString([], { month: "short", year: "numeric" })}</span>}
                {item.link && (
                  <a href={item.link} target="_blank" rel="noopener noreferrer" className="text-white/80 underline">External link</a>
                )}
              </div>
              {item.description && <p className="text-white/70 text-[15px] leading-relaxed mt-4 whitespace-pre-line break-words">{item.description}</p>}
              <p className="text-white/35 text-[12px] mt-4">Click a page to zoom in. Use the arrow keys to move between pages, and Esc to close.</p>
            </div>

            {pages.length === 0 && <p className="text-white/50 text-[14px]">This portfolio has no pages yet.</p>}

            {pages.map((p, i) => (
              <div key={p.path + i} ref={(el) => { refs.current[i] = el; }} data-index={i} className="mb-6 scroll-mt-4">
                <div
                  className="rounded-[4px] bg-white/[0.04] overflow-auto"
                  style={zoomed[i] ? { maxHeight: "92vh" } : { aspectRatio: "420 / 297" }}
                >
                  <img
                    src={storageUrl(supabase, p.path)}
                    alt={item.title + ", page " + (i + 1)}
                    loading={i < 2 ? "eager" : "lazy"}
                    draggable={false}
                    onClick={() => toggleZoom(i)}
                    className={zoomed[i] ? "block h-auto max-w-none cursor-zoom-out" : "block w-full h-full object-contain cursor-zoom-in"}
                    style={zoomed[i] ? { width: "220%" } : undefined}
                  />
                </div>
                <div className="text-white/35 text-[12px] font-mono mt-2">Page {i + 1}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}