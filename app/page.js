"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "../lib/supabase/client";
import { Avatar, Pill, CATEGORIES, SKILL_OPTIONS, initials, StatusBadge, IconStar, money } from "../components/ui";
import { budgetLabel, negotiableLabel } from "../lib/format";
import { checkIsAdmin } from "../lib/admin";
import SearchSuggest from "../components/SearchSuggest";
import ShowcaseStrip from "../components/ShowcaseStrip";
import ServiceCard from "../components/ServiceCard";

const SEARCH_CATEGORIES = CATEGORIES.filter((c) => c !== "All");

const HERO_SLIDES = [
  {
    image: "/hero/1.jpeg",
    phrase: "hire top architectural specialists.",
  },
  {
    image: "/hero/2.webp",
    phrase: "showcase your portfolio across Bangladesh.",
  },
  {
    image: "/hero/3.webp",
    phrase: "collaborate with secure escrow.",
  },
  {
    image: "/hero/4.webp",
    phrase: "connect Bangladesh’s brightest designers and firms.",
  },
  {
    image: "/hero/5.webp",
    phrase: "earn fair rates and accelerate your design career.",
  },
  {
    image: "/hero/1.jpeg",
    phrase: "vote for the month's finest design work.",
  },
  {
    image: "/hero/2.webp",
    phrase: "scale your studio on demand.",
  },
  {
    image: "/hero/3.webp",
    phrase: "turn student studio skills into real industry growth.",
  },
  {
    image: "/hero/4.webp",
    phrase: "tackle deadlines without the stress.",
  },
];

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
  const [hiding, setHiding] = useState(false);

  async function handleAdminHide(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm(`Admin: Hide post "${p.title}" from the public feed?`)) return;
    setHiding(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_set_project_hidden", {
        p_project: p.id,
        p_hide: true,
        p_reason: "Hidden by admin from feed",
      });
      if (rpcErr) {
        console.warn("admin_set_project_hidden RPC fallback:", rpcErr.message);
        const { error: updErr } = await supabase.from("projects").update({ status: "hidden" }).eq("id", p.id);
        if (updErr) throw updErr;
      }
      onDelete?.(p.id);
    } catch (err) {
      window.alert("Failed to hide post: " + (err.message || "Unknown error"));
      setHiding(false);
    }
  }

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
        if (delErr) {
          if (delErr.message?.includes("permission denied") || rpcErr.message?.includes("function") || rpcErr.code === "PGRST202") {
            throw new Error("Database deletion procedure not installed in Supabase yet. Please run the SQL setup script in your Supabase SQL Editor (see supabase/admin-complete-setup.sql).");
          }
          throw delErr;
        }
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
        <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleAdminHide}
            disabled={hiding || deleting}
            title="Hide post from public feed (Admin)"
            className="h-7 px-2.5 rounded-full bg-[#181818]/90 hover:bg-black text-amber-300 border border-amber-400/30 text-[11px] font-semibold flex items-center gap-1 shadow-lg transition-all hover:scale-105 disabled:opacity-50 backdrop-blur"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
              <line x1="1" y1="1" x2="23" y2="23"></line>
            </svg>
            <span>{hiding ? "…" : "Hide"}</span>
          </button>
          <button
            type="button"
            onClick={handleAdminDelete}
            disabled={deleting || hiding}
            title="Permanently delete post (Admin)"
            className="h-7 px-2.5 rounded-full bg-red-600/90 hover:bg-red-600 text-white text-[11px] font-semibold flex items-center gap-1 shadow-lg transition-all hover:scale-105 disabled:opacity-50"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
            <span>{deleting ? "…" : "Delete"}</span>
          </button>
        </div>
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
  const router = typeof window !== "undefined" ? null : null; // unused, using window directly
  const [projects, setProjects] = useState([]);
  const [gigs, setGigs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [gigsLoading, setGigsLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [cat, setCat] = useState("All");
  const [query, setQuery] = useState("");
  const [feedTab, setFeedTab] = useState("projects"); // "projects" | "gigs"
  const [heroIndex, setHeroIndex] = useState(0);
  const [showFirstDealAd, setShowFirstDealAd] = useState(true);
  const [howItWorksVisible, setHowItWorksVisible] = useState(false);
  const howItWorksRef = useRef(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem("plinth-hide-first-deal-ad") === "1") {
        setShowFirstDealAd(false);
      }
    } catch {}
  }, []);

  function dismissFirstDealAd() {
    setShowFirstDealAd(false);
    try {
      sessionStorage.setItem("plinth-hide-first-deal-ad", "1");
    } catch {}
  }

  // Read feedTab from URL on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const feedParam = params.get("feed");
      if (feedParam === "services") setFeedTab("services");
    }
  }, []);

  // Update URL when feed tab changes
  function switchFeed(tab) {
    setFeedTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (tab === "services") url.searchParams.set("feed", "services");
      else url.searchParams.delete("feed");
      window.history.replaceState({}, "", url.toString());
    }
  }

  // Synchronized hero rotation (every 5 seconds)
  useEffect(() => {
    const timer = setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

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
        (p) => p.status !== "direct" && p.status !== "chat" && !p.is_direct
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
          const isStudent = prof.account_type === "student" && !isFirm;
          const roleLabel = isFirm ? "Firm" : isClient ? "Client" : isStudent ? "Student" : "Architect";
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

    const channel = supabase
      .channel("public-feed-projects")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "projects" },
        () => {
          if (!cancelled) load();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, []);

  // Load services feed
  useEffect(() => {
    if (feedTab !== "services") return;
    let cancelled = false;
    async function loadGigs() {
      setGigsLoading(true);
      const { data: gigsData } = await supabase
        .from("gigs")
        .select("*")
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(50);
      if (cancelled) return;

      if (!gigsData || gigsData.length === 0) {
        setGigs([]);
        setGigsLoading(false);
        return;
      }

      // Fetch owners
      const ownerIds = [...new Set(gigsData.map((g) => g.owner_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url, rating_sum, rating_count, verification_status")
        .in("id", ownerIds);
      if (cancelled) return;

      const profileMap = {};
      (profiles || []).forEach((p) => { profileMap[p.id] = p; });

      setGigs(gigsData.map((g) => ({
        ...g,
        owner: profileMap[g.owner_id] || {},
      })));
      setGigsLoading(false);
    }
    loadGigs();

    const gigsChannel = supabase
      .channel("public-feed-gigs")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gigs" },
        () => {
          if (!cancelled) loadGigs();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(gigsChannel);
    };
  }, [feedTab]);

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

  const filteredGigs = useMemo(() => gigs.filter((g) => {
    const catOk = cat === "All" || g.category === cat;
    const q = query.trim().toLowerCase();
    const qOk =
      !q ||
      (g.title || "").toLowerCase().includes(q) ||
      (g.description || "").toLowerCase().includes(q) ||
      (g.category || "").toLowerCase().includes(q) ||
      (g.tags || []).some((t) => (t || "").toLowerCase().includes(q));
    return catOk && qOk;
  }), [gigs, cat, query]);

  async function handleServiceMessage(service) {
    window.location.href = `/services/${service.id}`;
  }

  return (
    <div className="w-full overflow-x-hidden">
      {/* Full-width Hero Section: keeps same cinematic dark styling in day & night mode */}
      <section className="relative w-full border-b border-line overflow-hidden sheet bg-[#181818] text-white">
        <div className="bg-slides">
          {HERO_SLIDES.map((slide, i) => (
            <div
              key={slide.phrase}
              className={`hero-bg-slide absolute inset-0 bg-cover bg-center transition-opacity duration-1000 ease-in-out ${
                i === heroIndex ? "opacity-100 is-active" : "opacity-0 pointer-events-none"
              }`}
              style={{ backgroundImage: `url('${slide.image}')` }}
            />
          ))}
        </div>

        <div className="crop-tl"></div>
        <div className="crop-br"></div>

        <div className="relative z-10 max-w-7xl mx-auto px-5 md:px-8 py-16 md:py-24">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 font-mono text-[12px] text-accent border border-accent/40 bg-accentsoft/60 px-3 py-1 rounded-full mb-6">
              <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" aria-hidden="true"></span> Open for new projects
            </span>
            <h1 className="font-display font-extrabold text-[36px] leading-[1.08] sm:text-[46px] md:text-[56px] md:leading-[1.05] text-white text-balance break-words min-h-[96px] sm:min-h-[115px] md:min-h-[135px]">
              <span>The platform to </span>
              <span
                key={heroIndex}
                className="inline-block text-accent animate-heroText"
              >
                {HERO_SLIDES[heroIndex].phrase}
              </span>
            </h1>
            <p className="mt-5 text-[15.5px] md:text-[17.5px] text-white/75 leading-relaxed max-w-xl">
              Built exclusively for Bangladeshi architects, students, and studios. Fair rates for growing talent, complete escrow protection for clients, and zero payment disputes.
            </p>

            {/* Slide indicator dots */}
            <div className="flex items-center gap-1.5 mt-5">
              {HERO_SLIDES.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setHeroIndex(i)}
                  aria-label={`Go to slide ${i + 1}`}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    i === heroIndex
                      ? "w-6 bg-accent"
                      : "w-1.5 bg-white/30 hover:bg-white/60"
                  }`}
                />
              ))}
            </div>

            {/* Search Input */}
            <div className="mt-7 max-w-xl">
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

      {/* First Deal Free Promo Banner */}
      {showFirstDealAd && (
        <section
          aria-label="First deal free promotion"
          className="relative w-full border-b border-line bg-gradient-to-r from-[#211E17] via-[#25221B] to-[#1D202A] text-white"
        >
          <div className="max-w-7xl mx-auto px-5 md:px-8 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 pr-12 md:pr-14">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0">
              <span className="inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 font-mono text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[var(--amber-soft,#3A2F1C)] text-[var(--amber,#D7A354)] border border-[var(--amber,#D7A354)]/40">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--amber,#D7A354)]" aria-hidden="true" />
                0% Platform Fee
              </span>
              <div className="min-w-0">
                <p className="font-display font-bold text-[15px] sm:text-[16px] text-white leading-snug">
                  Your First Deal on Plinth is 100% Free
                </p>
                <p className="text-[13px] text-white/70 leading-snug">
                  Post a project or complete your first client deal with zero platform commission.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                href="/post"
                className="px-4 py-2 rounded-[8px] bg-[var(--amber,#D7A354)] hover:opacity-90 text-[#181818] font-semibold text-[13px] transition-opacity"
              >
                Post a Project
              </Link>
              <Link
                href="/agents"
                className="px-4 py-2 rounded-[8px] border border-white/20 hover:border-white/40 bg-white/5 hover:bg-white/10 text-white font-medium text-[13px] transition-colors"
              >
                Browse Talent
              </Link>
            </div>
          </div>

          <button
            type="button"
            onClick={dismissFirstDealAd}
            aria-label="Dismiss promotion"
            className="absolute top-3.5 right-4 w-7 h-7 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors"
          >
            &times;
          </button>
        </section>
      )}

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

      {/* Open Projects / Services Section */}
      <section className="bg-paper border-b border-line py-12">
        <div className="max-w-[1400px] mx-auto px-5 md:px-8">
          {/* Feed toggle + header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-7">
            <div>
              <h2 id="open-projects" className="font-display font-bold text-[22px] text-ink scroll-mt-36">
                {feedTab === "projects" ? "Collab in Projects" : "Gigs"}
              </h2>
              <p className="text-[13px] text-inksoft mt-0.5">
                {feedTab === "projects" ? "Browse projects posted by clients." : "Browse what experts offer — message them directly."}
              </p>
            </div>
            {/* Toggle pills */}
            <div className="flex items-center gap-1.5 p-1 rounded-[10px] border border-line bg-paperdim self-start sm:self-center shrink-0">
              <button
                type="button"
                onClick={() => switchFeed("projects")}
                className={`flex items-center gap-1.5 text-[13px] font-medium px-4 py-2 rounded-[7px] transition-all ${feedTab === "projects" ? "bg-ink text-paper shadow-sm" : "text-inksoft hover:text-ink"}`}
              >
                Collab in Projects
              </button>
              <button
                type="button"
                onClick={() => switchFeed("services")}
                className={`flex items-center gap-1.5 text-[13px] font-medium px-4 py-2 rounded-[7px] transition-all ${feedTab === "services" ? "bg-ink text-paper shadow-sm" : "text-inksoft hover:text-ink"}`}
              >
                Gigs
              </button>
            </div>
          </div>

          {/* Post CTA */}
          <div className="mb-6 flex items-center gap-3">
            {feedTab === "projects" ? (
              <Link href="/post" className="inline-flex items-center gap-2 text-[13px] font-medium px-4 py-2 rounded-[8px] border border-accent/40 text-accent bg-accent/10 hover:bg-accent/15 transition-colors">
                + Post a project
              </Link>
            ) : (
              <Link href="/services/new" className="inline-flex items-center gap-2 text-[13px] font-medium px-4 py-2 rounded-[8px] border border-accent/40 text-accent bg-accent/10 hover:bg-accent/15 transition-colors">
                + Post a gig
              </Link>
            )}
          </div>

          {/* Projects feed */}
          {feedTab === "projects" && (
            loading ? (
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
                <Link href="/post" className="inline-block mt-3 text-accent text-[13px] underline">Post a project</Link>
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
            )
          )}

          {/* Services feed */}
          {feedTab === "services" && (
            gigsLoading ? (
              <div className={GRID_CLASS}>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                  <div key={i} className="border border-line rounded-[14px] overflow-hidden w-full h-[380px] animate-pulse bg-surface">
                    <div className="h-[160px] bg-paperdim"></div>
                    <div className="p-4 space-y-3">
                      <div className="h-4 w-16 bg-paperdim rounded-full"></div>
                      <div className="h-5 w-4/5 bg-paperdim rounded"></div>
                      <div className="h-3 w-full bg-paperdim rounded"></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredGigs.length === 0 ? (
              <div className="border border-dashed border-line rounded-[14px] py-20 text-center text-inksoft bg-surface/50">
                <p className="text-[14px]">No gigs posted yet.</p>
                <Link href="/services/new" className="inline-block mt-3 text-accent text-[13px] underline">Post your first gig</Link>
              </div>
            ) : (
              <div className={GRID_CLASS}>
                {filteredGigs.map((g) => (
                  <ServiceCard key={g.id} service={g} onMessage={handleServiceMessage} />
                ))}
              </div>
            )
          )}
        </div>
      </section>

      {/* How It Works Section: Scroll-triggered reveal */}
      <section ref={howItWorksRef} className="max-w-7xl mx-auto px-5 md:px-8 py-14">
        <div
          className={`mb-8 transition-all duration-700 ease-out ${
            howItWorksVisible
              ? "opacity-100 translate-y-0"
              : "opacity-0 translate-y-6"
          }`}
        >
          <span className="font-mono text-[11.5px] uppercase tracking-wider text-accent font-semibold block mb-1.5">
            The Platform Workflow
          </span>
          <h2 className="font-display font-bold text-[24px] sm:text-[28px] text-ink">
            How it works
          </h2>
          <p className="mt-2 text-[14px] sm:text-[15px] text-inksoft max-w-2xl leading-relaxed">
            From posting a project or gig to instant wallet payout &mdash; built exclusively for Bangladeshi architecture studios, architects, and student designers.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Step 01 */}
          <div
            className={`border border-line rounded-[14px] bg-surface p-6 shadow-sm hover:border-accent/40 transition-all duration-700 ease-out flex flex-col justify-between ${
              howItWorksVisible
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-8"
            }`}
            style={{ transitionDelay: howItWorksVisible ? "100ms" : "0ms" }}
          >
            <div>
              <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center font-mono text-[12px] font-bold text-accent mb-4">
                01
              </div>
              <h3 className="font-display font-semibold text-[16px] text-ink mb-2">Post Projects or Gigs</h3>
              <p className="text-[13.5px] text-inksoft leading-relaxed">
                Post a project to collab with budget and deadline, or publish a gig showcasing your architectural skills, starting price, and sample work.
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-line/60">
              <span className="font-mono text-[11px] text-accent/90">Collab &amp; Gigs</span>
            </div>
          </div>

          {/* Step 02 */}
          <div
            className={`border border-line rounded-[14px] bg-surface p-6 shadow-sm hover:border-accent/40 transition-all duration-700 ease-out flex flex-col justify-between ${
              howItWorksVisible
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-8"
            }`}
            style={{ transitionDelay: howItWorksVisible ? "200ms" : "0ms" }}
          >
            <div>
              <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center font-mono text-[12px] font-bold text-accent mb-4">
                02
              </div>
              <h3 className="font-display font-semibold text-[16px] text-ink mb-2">Direct Chat & Offers</h3>
              <p className="text-[13.5px] text-inksoft leading-relaxed">
                Message talent directly from any gig or project, share CAD / Rhino / Revit files, and create or accept custom deals right inside chat.
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-line/60">
              <span className="font-mono text-[11px] text-accent/90">Direct Collaboration</span>
            </div>
          </div>

          {/* Step 03 */}
          <div
            className={`border border-line rounded-[14px] bg-surface p-6 shadow-sm hover:border-accent/40 transition-all duration-700 ease-out flex flex-col justify-between ${
              howItWorksVisible
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-8"
            }`}
            style={{ transitionDelay: howItWorksVisible ? "300ms" : "0ms" }}
          >
            <div>
              <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center font-mono text-[12px] font-bold text-accent mb-4">
                03
              </div>
              <h3 className="font-display font-semibold text-[16px] text-ink mb-2">Fund Secure Escrow</h3>
              <p className="text-[13.5px] text-inksoft leading-relaxed">
                Clients pay safely via bKash into platform escrow before work begins. Funds stay protected while creators deliver with 100% confidence.
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-line/60">
              <span className="font-mono text-[11px] text-accent/90">100% Escrow Protection</span>
            </div>
          </div>

          {/* Step 04 */}
          <div
            className={`border border-line rounded-[14px] bg-surface p-6 shadow-sm hover:border-accent/40 transition-all duration-700 ease-out flex flex-col justify-between ${
              howItWorksVisible
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-8"
            }`}
            style={{ transitionDelay: howItWorksVisible ? "400ms" : "0ms" }}
          >
            <div>
              <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center font-mono text-[12px] font-bold text-accent mb-4">
                04
              </div>
              <h3 className="font-display font-semibold text-[16px] text-ink mb-2">Approve & Instant Payout</h3>
              <p className="text-[13.5px] text-inksoft leading-relaxed">
                Review final renders, drawings, or models. Once approved, escrow funds release instantly to the talent&apos;s wallet with zero payment disputes.
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-line/60">
              <span className="font-mono text-[11px] text-accent/90">Zero Disputes Payout</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}