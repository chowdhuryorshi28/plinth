"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

// ---- You can edit these ----
const PREFIX = "Search ";
const STATIC_PLACEHOLDER = "What do you need help with?";
const EXAMPLES = ["3D modeling", "Render", "CAD drafting", "Revit", "Floor plan", "Presentation boards", "Physical model", "Interior design"];
const COMMON_TERMS = [
  "3D modeling", "Render", "CAD drafting", "Floor plan", "Presentation board", "Physical model",
  "Concept design", "Site analysis", "Landscape", "Interior design", "Thesis", "Animation",
];
const SOFTWARE_LABEL = "Software";
const MAX_SUGGESTIONS = 6;
// -----------------------------

function buildOptions(query, categories, software) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const seen = new Set();
  const all = [];
  const add = (label, kind, tag, order) => {
    const key = (label || "").toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    all.push({ label, kind, tag, order });
  };
  categories.forEach((c) => add(c, "category", "Category", 0));
  software.forEach((s) => add(s, "software", SOFTWARE_LABEL, 1));
  COMMON_TERMS.forEach((t) => add(t, "term", "Popular", 2));

  return all
    .map((o) => {
      const lower = o.label.toLowerCase();
      if (!lower.includes(q)) return null;
      const wordStart = lower.split(/[\s\-/&]+/).some((w) => w.startsWith(q));
      return { ...o, rank: wordStart ? 0 : 1 };
    })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank || a.order - b.order || a.label.localeCompare(b.label))
    .slice(0, MAX_SUGGESTIONS);
}

function Highlight({ text, query }) {
  const q = query.trim();
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <strong className="font-bold text-ink">{text.slice(i, i + q.length)}</strong>
      {text.slice(i + q.length)}
    </>
  );
}

function useTypedPlaceholder(enabled) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let index = 0;
    let count = 0;
    let phase = "type";
    let timer;
    const tick = () => {
      const word = EXAMPLES[index % EXAMPLES.length];
      if (phase === "type") {
        count += 1;
        setText(word.slice(0, count));
        if (count >= word.length) {
          phase = "erase";
          timer = setTimeout(tick, 1400);
        } else {
          timer = setTimeout(tick, 75);
        }
      } else {
        count -= 1;
        setText(word.slice(0, Math.max(count, 0)));
        if (count <= 0) {
          phase = "type";
          index += 1;
          timer = setTimeout(tick, 350);
        } else {
          timer = setTimeout(tick, 35);
        }
      }
    };
    timer = setTimeout(tick, 600);
    return () => clearTimeout(timer);
  }, [enabled]);
  return text;
}

export default function SearchSuggest({ value, onChange, categories = [], software = [], onPickCategory, onSelect }) {
  const listId = useId();
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [reduced, setReduced] = useState(false);
  const [rect, setRect] = useState(null);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (e) => setReduced(e.matches);
    if (mq.addEventListener) mq.addEventListener("change", handler);
    return () => { if (mq.removeEventListener) mq.removeEventListener("change", handler); };
  }, []);

  useEffect(() => {
    function onDown(e) {
      const inWrap = wrapRef.current && wrapRef.current.contains(e.target);
      const inList = listRef.current && listRef.current.contains(e.target);
      if (!inWrap && !inList) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, []);

  const typed = useTypedPlaceholder(!reduced && value === "");
  const options = useMemo(() => buildOptions(value, categories, software), [value, categories, software]);
  const showList = open && options.length > 0 && value.trim() !== "";

  useEffect(() => {
    if (!showList) return;
    const measure = () => {
      const el = inputRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setRect({ top: r.bottom, left: r.left, width: r.width });
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [showList, value]);

  function choose(opt) {
    if (opt.kind === "category" && onPickCategory) {
      onPickCategory(opt.label);
      onChange("");
    } else {
      onChange(opt.label);
    }
    setOpen(false);
    setActive(-1);
    if (inputRef.current) inputRef.current.blur();
    if (onSelect) onSelect(opt);
  }

  function submit() {
    setOpen(false);
    setActive(-1);
    if (inputRef.current) inputRef.current.blur();
    if (onSelect) onSelect(null);
  }

  function onKeyDown(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      if (options.length) setActive((a) => (a + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (options.length) setActive((a) => (a <= 0 ? options.length - 1 : a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (showList && active >= 0 && options[active]) choose(options[active]);
      else submit();
    } else if (e.key === "Escape") {
      if (showList) {
        e.preventDefault();
        setOpen(false);
        setActive(-1);
      } else if (value) {
        onChange("");
      }
    }
  }

  return (
    <div ref={wrapRef} className="relative w-full text-ink">
      <svg
        width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        className="absolute left-4 top-1/2 -translate-y-1/2 text-inksoft pointer-events-none"
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="M20 20l-4.2-4.2" />
      </svg>

      <input
        ref={inputRef}
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        name="search"
        autoComplete="off"
        aria-label="Search projects"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? listId + "-" + active : undefined}
        className="w-full h-12 pl-11 pr-[84px] rounded-[12px] border border-line text-ink text-[14px] bg-surface focus:outline-none focus:border-accent transition-colors shadow-sm"
      />

      {value === "" && (
        <span aria-hidden="true" className="absolute left-11 right-[56px] top-1/2 -translate-y-1/2 text-[14px] text-inksoft opacity-85 pointer-events-none truncate select-none">
          {reduced ? STATIC_PLACEHOLDER : (
            <>
              {PREFIX}{typed}
              <span className="inline-block w-px h-[1.1em] bg-inksoft opacity-70 ml-0.5 align-[-0.15em] animate-pulse"></span>
            </>
          )}
        </span>
      )}

      {value !== "" && (
        <button
          type="button"
          aria-label="Clear search"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { onChange(""); setOpen(false); setActive(-1); if (inputRef.current) inputRef.current.focus(); }}
          className="absolute right-12 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full text-inksoft hover:text-ink flex items-center justify-center transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}

      <button
        type="button"
        onClick={submit}
        aria-label="Search"
        className="btn-press absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-[9px] bg-ink text-paper flex items-center justify-center hover:bg-accent hover:text-white transition-colors shrink-0"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </button>

      {mounted && showList && rect && createPortal(
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          style={{ position: "fixed", top: rect.top + 6, left: rect.left, width: rect.width }}
          className="z-[60] rounded-[12px] border border-line bg-surface shadow-2xl overflow-hidden py-1 text-ink"
        >
          {options.map((opt, i) => (
            <li
              key={opt.kind + opt.label}
              id={listId + "-" + i}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); choose(opt); }}
              onMouseEnter={() => setActive(i)}
              className={`flex items-center justify-between gap-3 px-4 min-h-[44px] cursor-pointer text-[14px] transition-colors ${i === active ? "bg-paperdim text-ink" : "text-inksoft"}`}
            >
              <span className="truncate"><Highlight text={opt.label} query={value} /></span>
              <span className="text-[12px] text-inksoft opacity-80 shrink-0">{opt.tag}</span>
            </li>
          ))}
        </ul>,
        document.body
      )}
    </div>
  );
}
