"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import {
  Avatar,
  initials,
  IconSearch,
  IconStar,
  IconCheck,
  IconShieldCheck,
  SKILL_OPTIONS,
} from "../../components/ui";
import VerifiedBadge from "../../components/VerifiedBadge";
import PortfolioViewer from "../../components/PortfolioViewer";
import { getPages, storageUrl } from "../../lib/portfolio";

function PinIcon({ className = "shrink-0" }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

const PAGE_SIZE = 20;

export default function ExpertsDirectoryPage() {
  const supabase = createClient();
  const [experts, setExperts] = useState([]);
  const [portfoliosMap, setPortfoliosMap] = useState({});
  const [skillScoresMap, setSkillScoresMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [viewingPortfolio, setViewingPortfolio] = useState(null);

  // Load a page of experts plus batched portfolios and skill scores
  async function fetchExpertsBatch(pageIndex, isInitial = false) {
    if (isInitial) setLoading(true);
    else setLoadingMore(true);

    try {
      const from = pageIndex * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      // Query 1: Fetch 20 profiles
      const { data: profilesData, error: profilesErr } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url, specialty, district, bio, skills, rating_sum, rating_count, completed_count, verification_status, email_verified, featured_portfolio_id, created_at, available_for_work")
        .eq("search_ready", true)
        .order("rating_sum", { ascending: false })
        .range(from, to);

      if (profilesErr) throw profilesErr;

      const newProfiles = profilesData || [];
      setHasMore(newProfiles.length === PAGE_SIZE);

      if (newProfiles.length === 0) {
        if (isInitial) setExperts([]);
        return;
      }

      const expertIds = newProfiles.map((p) => p.id);

      // Query 2: Batch portfolios for these experts
      const { data: portfoliosData } = await supabase
        .from("portfolio_items")
        .select("*")
        .in("profile_id", expertIds)
        .order("created_at", { ascending: false });

      // Determine best portfolio per expert:
      // 1. Explicitly featured (profile.featured_portfolio_id)
      // 2. Fallback: newest portfolio with the most pages
      const bestPortfolioByProfile = {};
      const itemsByProfile = {};
      (portfoliosData || []).forEach((item) => {
        if (!itemsByProfile[item.profile_id]) itemsByProfile[item.profile_id] = [];
        itemsByProfile[item.profile_id].push(item);
      });

      newProfiles.forEach((p) => {
        const userItems = itemsByProfile[p.id] || [];
        if (userItems.length === 0) return;

        if (p.featured_portfolio_id) {
          const featured = userItems.find((it) => it.id === p.featured_portfolio_id);
          if (featured) {
            bestPortfolioByProfile[p.id] = featured;
            return;
          }
        }

        // Fallback: newest with most pages
        const sorted = [...userItems].sort((a, b) => {
          const pagesA = getPages(a).length;
          const pagesB = getPages(b).length;
          if (pagesB !== pagesA) return pagesB - pagesA;
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
        });
        bestPortfolioByProfile[p.id] = sorted[0];
      });

      // Query 3: Batch skill scores (if function or view exists, else fallback gracefully)
      let scoresByProfile = {};
      try {
        const { data: scoresData, error: scoresErr } = await supabase
          .rpc("get_experts_skill_scores", { expert_ids: expertIds });
        if (!scoresErr && Array.isArray(scoresData)) {
          scoresData.forEach((s) => {
            if (!scoresByProfile[s.expert_id]) scoresByProfile[s.expert_id] = [];
            scoresByProfile[s.expert_id].push(s);
          });
        }
      } catch (e) {
        // Table or RPC may not exist yet in Phase 1; fallback gracefully
      }

      setPortfoliosMap((prev) => ({ ...prev, ...bestPortfolioByProfile }));
      setSkillScoresMap((prev) => ({ ...prev, ...scoresByProfile }));

      setExperts((prev) => (isInitial ? newProfiles : [...prev, ...newProfiles]));
      setPage(pageIndex);
    } catch (err) {
      console.error("Error loading experts directory:", err);
    } finally {
      if (isInitial) setLoading(false);
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    fetchExpertsBatch(0, true);
  }, []);

  function loadMore() {
    if (loadingMore || !hasMore) return;
    fetchExpertsBatch(page + 1, false);
  }

  // Filter in memory for query and skill category
  const filtered = useMemo(() => {
    return experts.filter((item) => {
      if (category !== "All") {
        const hasSkill = (item.skills || []).some(
          (s) => s.toLowerCase() === category.toLowerCase()
        );
        if (!hasSkill) return false;
      }
      if (query.trim()) {
        const q = query.toLowerCase();
        const nameMatch = (item.display_name || "").toLowerCase().includes(q);
        const specMatch = (item.specialty || "").toLowerCase().includes(q);
        const distMatch = (item.district || "").toLowerCase().includes(q);
        const bioMatch = (item.bio || "").toLowerCase().includes(q);
        const skillMatch = (item.skills || []).some((s) => s.toLowerCase().includes(q));
        if (!nameMatch && !specMatch && !distMatch && !bioMatch && !skillMatch) return false;
      }
      return true;
    });
  }, [experts, query, category]);

  return (
    <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 space-y-8">
      {/* Header */}
      <div>
        <h1 className="font-display font-extrabold text-[28px] md:text-[34px] text-ink tracking-tight mb-2">
          Find Experts
        </h1>
        <p className="text-[14px] md:text-[15px] text-inksoft max-w-2xl">
          Browse verified architects and architectural specialists ready to collaborate on your projects.
        </p>
      </div>

      {/* Search and Category Filters */}
      <div className="space-y-4">
        <div className="relative max-w-md">
          <IconSearch
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-inksoft"
          />
          <input
            type="text"
            placeholder="Search by name, software, skill or district…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full h-11 pl-10 pr-9 rounded-[8px] border border-line text-[13.5px] text-ink placeholder-inksoft/60 bg-surface focus:outline-none focus:border-accent transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-inksoft hover:text-ink text-[12px] p-1"
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        {/* Skill Category Pills */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none items-center">
          <span className="text-[12px] text-inksoft font-medium uppercase tracking-wider shrink-0 mr-1 hidden sm:inline">
            Skill:
          </span>
          {["All", ...SKILL_OPTIONS].map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setCategory(opt)}
              className={`shrink-0 text-[12.5px] font-medium px-3 py-1 rounded-[8px] border transition-all ${
                category === opt
                  ? "bg-ink text-paper border-ink shadow-sm"
                  : "border-line text-inksoft hover:text-ink bg-surface hover:border-ink/40"
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      {/* Directory List View */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="border border-line rounded-[14px] bg-surface p-6 animate-pulse flex flex-col md:flex-row gap-6 items-stretch"
            >
              <div className="flex-1 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 rounded-full bg-paperdim shrink-0"></div>
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-48 bg-paperdim rounded"></div>
                    <div className="h-3 w-32 bg-paperdim rounded"></div>
                  </div>
                </div>
                <div className="h-3 w-full bg-paperdim rounded"></div>
                <div className="h-3 w-2/3 bg-paperdim rounded"></div>
              </div>
              <div className="w-full md:w-72 h-44 bg-paperdim rounded-[10px]"></div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="border border-dashed border-line rounded-[14px] bg-surface/50 py-20 text-center text-inksoft space-y-3">
          <p className="font-display font-medium text-[16px] text-ink">
            No experts found
          </p>
          <p className="text-[13.5px] max-w-sm mx-auto">
            Try adjusting your search keywords or switching filters to view more profiles.
          </p>
          {(query || category !== "All") && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setCategory("All");
              }}
              className="text-[13px] text-accent hover:underline font-medium inline-block pt-1"
            >
              Reset all filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const portfolio = portfoliosMap[item.id];
            const portfolioPages = portfolio ? getPages(portfolio) : [];
            const coverThumb = portfolioPages[0] ? storageUrl(supabase, portfolioPages[0].thumb) : "";
            const rating = item.rating_count ? (item.rating_sum / item.rating_count).toFixed(1) : null;
            const topScores = (skillScoresMap[item.id] || []).slice(0, 3);

            return (
              <div
                key={item.id}
                className="border border-line rounded-[14px] bg-surface p-5 md:p-6 hover:border-accent/40 transition-all flex flex-col md:flex-row gap-6 items-stretch justify-between"
              >
                {/* On Phone: cover on top if portfolio exists */}
                {portfolio && coverThumb && (
                  <div className="md:hidden">
                    <button
                      type="button"
                      onClick={() => setViewingPortfolio(portfolio)}
                      className="group block w-full text-left rounded-[10px] overflow-hidden border border-line bg-paperdim relative aspect-[16/10]"
                      aria-label={"View portfolio " + (portfolio.title || "")}
                    >
                      <img
                        src={coverThumb}
                        alt={portfolio.title || "Portfolio"}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent flex flex-col justify-end p-3">
                        <div className="text-white text-[13px] font-display font-bold truncate">
                          {portfolio.title || "Portfolio"}
                        </div>
                        <div className="text-white/80 text-[11px] flex items-center justify-between mt-0.5 font-mono">
                          <span>{portfolio.category || "Design"}</span>
                          <span>{portfolioPages.length} {portfolioPages.length === 1 ? "page" : "pages"}</span>
                        </div>
                      </div>
                    </button>
                  </div>
                )}

                {/* LEFT: Identity Block */}
                <div className="flex-1 flex flex-col justify-between min-w-0">
                  <div className="space-y-3">
                    <div className="flex items-start gap-3.5">
                      <Link href={`/agents/${item.id}`} className="shrink-0">
                        <Avatar tag={initials(item.display_name)} size={52} src={item.avatar_url} />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={`/agents/${item.id}`}
                            className="font-display font-bold text-[17px] text-ink hover:text-accent transition-colors truncate"
                          >
                            {item.display_name}
                          </Link>
                          {item.email_verified && <VerifiedBadge verified={true} />}
                          {item.verification_status === "verified" && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border border-emerald-500/30 text-emerald-500 bg-emerald-500/10">
                              <IconShieldCheck size={11} /> Verified
                            </span>
                          )}
                        </div>

                        {/* Specialty / Headline */}
                        {item.specialty && (
                          <p className="text-[13px] text-accent font-medium truncate mt-0.5">
                            {item.specialty}
                          </p>
                        )}

                        {/* District */}
                        {item.district && (
                          <div className="inline-flex items-center gap-1 text-[12px] text-inksoft mt-1">
                            <PinIcon />
                            <span>{item.district}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Bio excerpt */}
                    {item.bio && (
                      <p className="text-[13px] text-inksoft line-clamp-2 leading-relaxed">
                        {item.bio}
                      </p>
                    )}

                    {/* Skills pills */}
                    {item.skills && item.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {item.skills.slice(0, 5).map((s) => (
                          <span
                            key={s}
                            className="text-[11px] font-mono text-inksoft bg-paperdim px-2 py-0.5 rounded-[4px] border border-line"
                          >
                            {s}
                          </span>
                        ))}
                        {item.skills.length > 5 && (
                          <span className="text-[11px] text-inksoft/70 px-1 py-0.5">
                            +{item.skills.length - 5}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bottom Stats: Rating + Count, Completed Projects, Top 3 Skill Scores */}
                  <div className="mt-5 pt-4 border-t border-line flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-4 text-[13px]">
                      {/* Rating */}
                      <div className="flex items-center gap-1.5 font-display font-semibold text-ink">
                        <IconStar size={14} className="text-[var(--amber,#D7A354)]" />
                        <span>{rating || "New"}</span>
                        {item.rating_count > 0 && (
                          <span className="text-[11.5px] text-inksoft font-normal font-sans">
                            ({item.rating_count})
                          </span>
                        )}
                      </div>

                      <span className="text-line">|</span>

                      {/* Completed Projects */}
                      <span className="text-inksoft font-mono text-[12.5px]">
                        {item.completed_count || 0} completed
                      </span>
                    </div>

                    {/* Top 3 Skill Scores (compact preview if available) */}
                    {topScores.length > 0 && (
                      <div className="flex items-center gap-2 flex-wrap">
                        {topScores.map((sc) => (
                          <span
                            key={sc.skill}
                            className="inline-flex items-center gap-1 text-[11px] font-mono bg-paperdim border border-line px-2 py-0.5 rounded-[4px] text-ink"
                          >
                            <span className="text-inksoft">{sc.skill}</span>
                            <span className="font-bold text-accent">{sc.avg_score}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT: Featured Portfolio (Desktop) */}
                {portfolio && coverThumb ? (
                  <div className="hidden md:block w-72 shrink-0 self-center">
                    <button
                      type="button"
                      onClick={() => setViewingPortfolio(portfolio)}
                      className="group block w-full text-left rounded-[10px] overflow-hidden border border-line bg-paperdim hover:border-accent/50 transition-all card-lift"
                      aria-label={"View portfolio " + (portfolio.title || "")}
                    >
                      <div className="relative aspect-[16/10] bg-paperdim overflow-hidden">
                        <img
                          src={coverThumb}
                          alt={portfolio.title || "Portfolio"}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10.5px] font-mono">
                          {portfolioPages.length} {portfolioPages.length === 1 ? "page" : "pages"}
                        </span>
                        <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors text-white text-[12.5px] font-medium opacity-0 group-hover:opacity-100">
                          View portfolio
                        </span>
                      </div>
                      <div className="p-3 bg-surface">
                        <div className="font-display font-bold text-[13.5px] text-ink truncate group-hover:text-accent transition-colors">
                          {portfolio.title || "Portfolio Piece"}
                        </div>
                        {portfolio.category && (
                          <div className="text-[11.5px] text-inksoft mt-0.5 truncate">
                            {portfolio.category}
                          </div>
                        )}
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="hidden md:flex w-72 shrink-0 items-center justify-center border border-dashed border-line rounded-[10px] p-6 text-center text-[12.5px] text-inksoft bg-paperdim/20">
                    No portfolio pieces yet
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination: Load More button */}
      {!loading && hasMore && (
        <div className="text-center pt-4">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="btn-press border border-line hover:border-accent text-ink hover:text-accent text-[13.5px] font-medium px-6 py-2.5 rounded-[8px] bg-surface transition-colors disabled:opacity-50"
          >
            {loadingMore ? "Loading more experts…" : "Load more"}
          </button>
        </div>
      )}

      {/* Portfolio Viewer Modal */}
      {viewingPortfolio && (
        <PortfolioViewer
          item={viewingPortfolio}
          owner={{ id: viewingPortfolio.profile_id }}
          supabase={supabase}
          onClose={() => setViewingPortfolio(null)}
        />
      )}
    </div>
  );
}
