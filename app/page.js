"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "../lib/supabase/client";
import { Avatar, Pill, CATEGORIES, SKILL_OPTIONS, initials, StatusBadge, IconStar } from "../components/ui";
import { budgetLabel, negotiableLabel } from "../lib/format";
import { checkIsAdmin } from "../lib/admin";
import SearchSuggest from "../components/SearchSuggest";
import ShowcaseStrip from "../components/ShowcaseStrip";

const SEARCH_CATEGORIES = CATEGORIES.filter((c) => c !== "All");

function PinIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function CoverPlaceholder({ category }) {
  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[#1E1E1E] text-inksoft"
    >
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 21h18" />
        <path d="M5 21V9l7-5 7 5v12" />
        <path d="M10 21v-6h4v6" />
      </svg>
      <span className="font-mono text-[11px] uppercase tracking-wide px-2.5 py-1 rounded-[6px] bg-paperdim border border-line text-ink">
        {category}
      </span>
    </div>
  );
}

function CardCover({ p }) {
  const scrollRef = useRef(null);
  const [index, setIndex] = useState(0);
  const images = p.images || [];
  const last = images.length - 1;
  const negotiable = negotiableLabel(p);

  function onScroll() {
    const el = scrollRef.current;
    if (!el || el.clientWidth === 0) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  }

  function goTo(e, i) {
    e.preventDefault();
    e.stopPropagation();
    const el = scrollRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(i, last));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="relative h-[160px] shrink-0 border-b border-line group/cover bg-paper">
      {images.length === 0 ? (
        <Link href={"/projects/" + p.id} className="block w-full h-full" aria-label={p.title}>
          <CoverPlaceholder category={p.category} />
        </Link>
      ) : (
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="no-scrollbar flex h-full overflow-x-auto snap-x snap-mandatory"
        >
          {images.map((url, i) => (
            <Link
              key={url}
              href={"/projects/" + p.id}
              className="snap-center shrink-0 w-full h-full block"
              aria-label={p.title + " image " + (i + 1)}
            >
              <img
                src={url}
                alt={p.title + " image " + (i + 1)}
                loading="lazy"
                draggable={false}
                className="w-full h-full object-cover"
              />
            </Link>
          ))}
        </div>
      )}

      {/* Solid high-contrast badge background for readability on any image */}
      {negotiable && (
        <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-black/85 backdrop-blur-md border border-white/20 text-white text-[11px] font-medium shadow-md pointer-events-none">
          {negotiable}
        </span>
      )}

      {images.length > 1 && (
        <>
          <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-[6px] bg-black/85 backdrop-blur-md border border-white/20 text-white text-[11px] font-mono shadow-md pointer-events-none">
            {index + 1}/{images.length}
          </span>
          {index > 0 && (
            <button
              type="button"
              onClick={(e) => goTo(e, index - 1)}
              aria-label="Previous image"
              className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/80 border border-white/20 text-white text-[16px] leading-none items-center justify-center opacity-0 group-hover/cover:opacity-100 transition-all hover:bg-black"
            >
              &lsaquo;
            </button>
          )}
          {index < last && (
            <button
              type="button"
              onClick={(e) => goTo(e, index + 1)}
              aria-label="Next image"
              className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/80 border border-white/20 text-white text-[16px] leading-none items-center justify-center opacity-0 group-hover/cover:opacity-100 transition-all hover:bg-black"
            >
              &rsaquo;
            </button>
          )}
          <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5 pointer-events-none">
            {images.map((url, i) => (
              <span
                key={url}
                className={"h-1.5 rounded-full transition-all " + (i === index ? "w-4 bg-white" : "w-1.5 bg-white/40")}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ProjectCard({ p, isAdmin, onDelete }) {
  const isFirm = p.is_firm || p.owner_role === "Firm";
  const ratingText = p.owner_rating ? p.owner_rating : "New";
  const supabase = createClient();
  const [deleting, setDeleting] = useState(false);

  async function handleAdminDelete(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm(`Admin: Permanently delete post "${p.title}"? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_delete_project", { p_project_id: p.id });
      if (rpcErr) {
        console.warn("admin_delete_project RPC fallback:", rpcErr.message);
        const { error: delErr } = await supabase.from("projects").delete().eq("id", p.id);
        if (delErr) throw delErr;
      }
      onDelete?.(p.id);
    } catch (err) {
      window.alert("Failed to delete post: " + (err.message || "Unknown error"));
      setDeleting(false);
    }
  }

  return (
    <div className="relative tick card-lift bg-surface border border-line rounded-[14px] overflow-hidden flex flex-col w-full h-[420px] shadow-sm hover:border-accent/40 transition-colors group">
      {isAdmin && (
        <button
          type="button"
          onClick={handleAdminDelete}
          disabled={deleting}
          title="Delete post (Admin)"
          className="absolute top-2.5 right-2.5 z-20 h-7 px-2 rounded-full bg-red-600/90 hover:bg-red-600 text-white text-[11px] font-semibold flex items-center gap-1 shadow-lg transition-all hover:scale-105 disabled:opacity-50"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
          <span>{deleting ? "…" : "Delete"}</span>
        </button>
      )}

      <CardCover p={p} />

      <Link href={"/projects/" + p.id} className="flex-1 min-h-0 p-4 flex flex-col gap-2 overflow-hidden text-left bg-surface">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Pill tone="accent">{p.category}</Pill>
            <StatusBadge status={p.status} />
          </div>
          <div
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink bg-paperdim px-2 py-0.5 rounded-full border border-line shrink-0"
            title={p.owner_rating ? `${p.owner_rating} rating` : "New agent"}
          >
            <IconStar size={11} className="text-[var(--amber,#D7A354)] shrink-0" />
            <span>{ratingText}</span>
          </div>
        </div>

        <h3 className="font-display font-bold text-[15.5px] leading-snug text-ink break-words line-clamp-2">{p.title}</h3>
        <p className="text-[12.5px] text-inksoft leading-snug line-clamp-2 break-words">{p.description}</p>

        {/* Owner row: avatar, name, role badge, location */}
        <div className="flex items-center justify-between gap-2 mt-1">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Avatar tag={initials(p.owner_name)} size={22} src={p.owner_avatar} />
            <span className="text-[12.5px] text-ink font-medium truncate">{p.owner_name}</span>
            <span
              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-[4px] border shrink-0 ${
                isFirm
                  ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/25"
                  : "bg-paperdim text-inksoft border-line"
              }`}
            >
              {p.owner_role || "Architect"}
            </span>
          </div>
          {p.location && (
            <span className="inline-flex items-center gap-1 text-[11.5px] text-inksoft min-w-0 max-w-[35%] shrink-0">
              <PinIcon />
              <span className="truncate">{p.location}</span>
            </span>
          )}
        </div>

        <div className="mt-auto pt-3 border-t border-line grid grid-cols-2 gap-3 bg-surface">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wide text-inksoft mb-0.5">Deadline</div>
            <div className="text-[12.5px] font-mono text-ink truncate">{p.deadline}</div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wide text-inksoft mb-0.5">Budget</div>
            <div className="text-[12.5px] font-mono font-semibold text-accent truncate">{budgetLabel(p)}</div>
          </div>
        </div>
      </Link>
    </div>
  );
}

const GRID_CLASS =
  "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5";

export default function FeedPage() {
  const supabase = createClient();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [cat, setCat] = useState("All");
  const [query, setQuery] = useState("");
  const [howItWorksVisible, setHowItWorksVisible] = useState(false);
  const howItWorksRef = useRef(null);

  useEffect(() => {
    checkIsAdmin(supabase).then((ok) => setIsAdmin(ok));
  }, []);

  useEffect(() => {
    const el = howItWorksRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setHowItWorksVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.18 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scrollToResults = () => {
    const el = document.getElementById("open-projects");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data, error } = await supabase
        .from("projects")
        .select("*, profiles!projects_owner_id_fkey(id, display_name, avatar_url, account_type, rating_sum, rating_count)")
        .or("status.eq.open,status.is.null")
        .order("created_at", { ascending: false })
        .limit(50);
      if (cancelled) return;
      if (error) {
        console.error(error);
        setProjects([]);
        setLoading(false);
        return;
      }

      // Strictly exclude any direct chat projects from the public feed
      const publicProjects = (data || []).filter(
        (p) => p.status !== "direct" && p.status !== "chat"
      );

      // Collect up to 3 images per project, in upload order.
      const imagesByProject = {};
      if (publicProjects.length > 0) {
        const { data: fileRows } = await supabase
          .from("project_files")
          .select("project_id, file_path, file_type, created_at")
          .in("project_id", publicProjects.map((p) => p.id))
          .order("created_at", { ascending: true });
        if (cancelled) return;
        (fileRows || []).forEach((f) => {
          if (!f.file_type || !f.file_type.startsWith("image/")) return;
          const list = imagesByProject[f.project_id] || (imagesByProject[f.project_id] = []);
          if (list.length >= 3) return;
          list.push(supabase.storage.from("project-files").getPublicUrl(f.file_path).data.publicUrl);
        });
      }

      // Check which owners are firms
      const ownerIds = Array.from(new Set(publicProjects.map((p) => p.owner_id).filter(Boolean)));
      let firmMap = {};
      if (ownerIds.length > 0) {
        const { data: firmRows } = await supabase
          .from("firms")
          .select("profile_id, company_name, company_type, district, verification_status")
          .in("profile_id", ownerIds);
        (firmRows || []).forEach((f) => {
          firmMap[f.profile_id] = f;
        });
      }

      setProjects(
        publicProjects.map((p) => {
          const ownerFirm = firmMap[p.owner_id];
          const prof = p.profiles || {};
          const isFirm = prof.account_type === "firm" || !!ownerFirm;
          const isClient = prof.account_type === "client" && !ownerFirm;
          const roleLabel = isFirm ? "Firm" : isClient ? "Client" : "Architect";
          const rating = prof.rating_count ? (prof.rating_sum / prof.rating_count).toFixed(1) : null;
          const displayName = (isFirm && ownerFirm?.company_name) ? ownerFirm.company_name : (prof.display_name || "Agent");

          return {
            ...p,
            owner_name: displayName,
            owner_avatar: prof.avatar_url,
            owner_role: roleLabel,
            is_firm: isFirm,
            owner_rating: rating,
            images: imagesByProject[p.id] || [],
          };
        })
      );
      setLoading(false);
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => projects.filter((p) => {
    const catOk = cat === "All" || p.category === cat;
    const q = query.trim().toLowerCase();
    const qOk =
      !q ||
      (p.title || "").toLowerCase().includes(q) ||
      (p.description || "").toLowerCase().includes(q) ||
      (p.location || "").toLowerCase().includes(q) ||
      (p.category || "").toLowerCase().includes(q) ||
      (p.software || []).some((s) => (s || "").toLowerCase().includes(q));
    return catOk && qOk;
  }), [projects, cat, query]);

  return (
    <div className="w-full overflow-x-hidden">
      {/* Full-width Hero Section: stretches edge-to-edge from left to right */}
      <section className="relative w-full border-b border-line overflow-hidden sheet">
        <div className="bg-slides">
          <div className="bg-slide"></div>
          <div className="bg-slide"></div>
          <div className="bg-slide"></div>
          <div className="bg-slide"></div>
          <div className="bg-slide"></div>
        </div>

        <div className="crop-tl"></div>
        <div className="crop-br"></div>

        <div className="relative z-10 max-w-7xl mx-auto px-5 md:px-8 py-16 md:py-24">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 font-mono text-[12px] text-accent border border-accent/30 bg-accentsoft px-3 py-1 rounded-full mb-6">
              <span className="w-1.5 h-1.5 rounded-full bg-accent" aria-hidden="true"></span> Open for new projects
            </span>
            <h1 className="font-display font-extrabold text-[36px] leading-[1.08] sm:text-[46px] md:text-[56px] md:leading-[1.05] text-ink text-balance break-words">
              Deadlines are knocking at the door?
            </h1>
            <p className="mt-5 text-[16px] md:text-[18px] text-inksoft leading-relaxed max-w-xl">
              Find architecture students, designers and specialists ready to help with your next project.
            </p>

            {/* Search Input */}
            <div className="mt-8 max-w-xl">
              <SearchSuggest
                value={query}
                onChange={setQuery}
                categories={SEARCH_CATEGORIES}
                software={SKILL_OPTIONS}
                onPickCategory={(c) => setCat(c)}
                onSelect={scrollToResults}
              />
            </div>

          </div>
        </div>
      </section>

      {/* Top 5 Showcase Strip */}
      <ShowcaseStrip />

      {/* Sticky Category Filter Bar */}
      <div className="sticky top-16 z-30 bg-paper/95 backdrop-blur border-b border-line">
        <div className="max-w-[1400px] mx-auto px-5 md:px-8 py-3 flex gap-2 overflow-x-auto no-scrollbar">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className={`shrink-0 text-[13px] font-medium px-4 py-2 rounded-[8px] border transition-colors ${
                cat === c
                  ? "bg-ink text-paper border-ink"
                  : "border-line text-inksoft hover:text-ink hover:border-line bg-paperdim"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Open Projects Section: 4 projects per row on desktop */}
      <section className="bg-paper border-b border-line py-12">
        <div className="max-w-[1400px] mx-auto px-5 md:px-8">
          <h2 id="open-projects" className="font-display font-bold text-[22px] text-ink mb-7 scroll-mt-36">Open projects</h2>

          {loading ? (
            <div className={GRID_CLASS}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <div key={i} className="border border-line rounded-[14px] overflow-hidden w-full h-[420px] animate-pulse bg-surface">
                  <div className="h-[160px] bg-paperdim"></div>
                  <div className="p-4 space-y-3">
                    <div className="h-5 w-20 bg-paperdim rounded-full"></div>
                    <div className="h-4 w-3/4 bg-paperdim rounded"></div>
                    <div className="h-3 w-full bg-paperdim rounded"></div>
                    <div className="h-3 w-5/6 bg-paperdim rounded"></div>
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="border border-dashed border-line rounded-[14px] py-20 text-center text-inksoft bg-surface/50">
              <p className="text-[14px]">No projects yet. Be the first to post one!</p>
            </div>
          ) : (
            <div className={GRID_CLASS}>
              {filtered.map((p) => (
                <ProjectCard
                  key={p.id}
                  p={p}
                  isAdmin={isAdmin}
                  onDelete={(id) => setProjects((prev) => prev.filter((item) => item.id !== id))}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* How It Works Section: Scroll-triggered reveal */}
      <section ref={howItWorksRef} className="max-w-7xl mx-auto px-5 md:px-8 py-14">
        <div
          className={`transition-all duration-700 ease-out ${
            howItWorksVisible
              ? "opacity-100 translate-y-0"
              : "opacity-0 translate-y-6"
          }`}
        >
          <h2 className="font-display font-bold text-[22px] text-ink mb-8">How it works</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div
            className={`border border-line rounded-[14px] bg-surface p-7 shadow-sm hover:border-accent/40 transition-all duration-700 ease-out ${
              howItWorksVisible
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-8"
            }`}
            style={{ transitionDelay: howItWorksVisible ? "100ms" : "0ms" }}
          >
            <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center font-mono text-[12px] font-bold text-accent mb-4">
              01
            </div>
            <h3 className="font-display font-semibold text-[16px] text-ink mb-2">Describe the work</h3>
            <p className="text-[13.5px] text-inksoft leading-relaxed">
              Title, deadline, budget, and reference files. Takes about two minutes.
            </p>
          </div>

          <div
            className={`border border-line rounded-[14px] bg-surface p-7 shadow-sm hover:border-accent/40 transition-all duration-700 ease-out ${
              howItWorksVisible
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-8"
            }`}
            style={{ transitionDelay: howItWorksVisible ? "250ms" : "0ms" }}
          >
            <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center font-mono text-[12px] font-bold text-accent mb-4">
              02
            </div>
            <h3 className="font-display font-semibold text-[16px] text-ink mb-2">Hear from agents</h3>
            <p className="text-[13.5px] text-inksoft leading-relaxed">
              Students message you directly with questions or an offer &mdash; you pick who fits.
            </p>
          </div>

          <div
            className={`border border-line rounded-[14px] bg-surface p-7 shadow-sm hover:border-accent/40 transition-all duration-700 ease-out ${
              howItWorksVisible
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-8"
            }`}
            style={{ transitionDelay: howItWorksVisible ? "400ms" : "0ms" }}
          >
            <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center font-mono text-[12px] font-bold text-accent mb-4">
              03
            </div>
            <h3 className="font-display font-semibold text-[16px] text-ink mb-2">Accept and pay</h3>
            <p className="text-[13.5px] text-inksoft leading-relaxed">
              Confirm a price in chat, and mark it complete once the work&apos;s done.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}