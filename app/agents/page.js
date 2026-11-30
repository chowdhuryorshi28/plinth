"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import {
  Avatar,
  initials,
  IconStar,
  IconShieldCheck,
  SKILL_OPTIONS,
} from "../../components/ui";
import VerifiedBadge from "../../components/VerifiedBadge";
import PortfolioViewer from "../../components/PortfolioViewer";
import VoteButton from "../../components/VoteButton";
import SearchSuggest from "../../components/SearchSuggest";
import SkillScores from "../../components/SkillScores";
import { PORTFOLIO_CATEGORIES, getPages, storageUrl } from "../../lib/portfolio";

const PAGE_SIZE = 50;

export default function ExpertsDirectoryPage() {
  const supabase = createClient();
  const [experts, setExperts] = useState([]);
  const [portfoliosMap, setPortfoliosMap] = useState({});
  const [portfolioCatsMap, setPortfolioCatsMap] = useState({});
  const [skillScoresMap, setSkillScoresMap] = useState({});
  const [showcaseBadgesMap, setShowcaseBadgesMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);

  // Filters & sorting
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [minRating, setMinRating] = useState(0);
  const [portfolioCategory, setPortfolioCategory] = useState("");
  const [availabilityOnly, setAvailabilityOnly] = useState(false);
  const [firmsOnly, setFirmsOnly] = useState(false);
  const [firmsMap, setFirmsMap] = useState({});
  const [sortBy, setSortBy] = useState("best_match");

  const [viewingPortfolio, setViewingPortfolio] = useState(null);
  const [user, setUser] = useState(null);
  const [currentUserProfile, setCurrentUserProfile] = useState(null);
  const [settings, setSettings] = useState(null);
  const [myVotes, setMyVotes] = useState({});

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data?.user || null;
      setUser(u);
      if (u) {
        supabase
          .from("profiles")
          .select("id, email_verified, created_at, suspended_at")
          .eq("id", u.id)
          .single()
          .then(({ data: p }) => setCurrentUserProfile(p || null));
      }
    });
    supabase.rpc("get_showcase_settings").then(({ data }) => setSettings(data || null));
  }, []);

  // Load a page of experts plus batched portfolios and skill scores
  async function fetchExpertsBatch(pageIndex, isInitial = false) {
    if (isInitial) setLoading(true);
    else setLoadingMore(true);

    try {
      const from = pageIndex * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      // Query 1: Fetch profiles (all accounts visible, even without ratings or portfolios)
      const { data: profilesData, error: profilesErr } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url, specialty, bio, skills, rating_sum, rating_count, completed_count, verification_status, email_verified, featured_portfolio_id, created_at, available_for_work, account_type")
        .order("rating_sum", { ascending: false, nullsFirst: false })
        .range(from, to);

      if (profilesErr) throw profilesErr;

      const newProfiles = profilesData || [];
      setHasMore(newProfiles.length === PAGE_SIZE);

      if (newProfiles.length === 0) {
        if (isInitial) setExperts([]);
        return;
      }

      const expertIds = newProfiles.map((p) => p.id);

      // Query 1b: Batch firms lookup so we know which profiles are firms
      const { data: firmsData } = await supabase
        .from("firms")
        .select("profile_id, company_name")
        .in("profile_id", expertIds);
      if (firmsData && firmsData.length > 0) {
        setFirmsMap((prev) => {
          const next = { ...prev };
          firmsData.forEach((f) => { next[f.profile_id] = f; });
          return next;
        });
      }

      // Query 2: Batch portfolios for these experts
      const { data: portfoliosData } = await supabase
        .from("portfolio_items")
        .select("*")
        .in("profile_id", expertIds)
        .order("created_at", { ascending: false });

      // Determine best portfolio and categories per expert
      const bestPortfolioByProfile = {};
      const itemsByProfile = {};
      const catsByProfile = {};

      (portfoliosData || []).forEach((item) => {
        if (!itemsByProfile[item.profile_id]) itemsByProfile[item.profile_id] = [];
        itemsByProfile[item.profile_id].push(item);

        if (!catsByProfile[item.profile_id]) catsByProfile[item.profile_id] = new Set();
        if (item.category) catsByProfile[item.profile_id].add(item.category);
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

      // Query 3: Batch skill scores (if function exists, else fallback gracefully)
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
        // Table or RPC may not exist yet; fallback gracefully
      }

      // Query 4: Batch showcase winner badges
      let badgesByProfile = {};
      try {
        const { data: badgesData } = await supabase
          .rpc("get_winner_badges_bulk", { p_profile_ids: expertIds });
        if (Array.isArray(badgesData)) {
          badgesData.forEach((b) => {
            badgesByProfile[b.profile_id] = b;
          });
        }
      } catch (e) {
        // Fallback gracefully
      }

      setPortfoliosMap((prev) => ({ ...prev, ...bestPortfolioByProfile }));
      setPortfolioCatsMap((prev) => ({ ...prev, ...catsByProfile }));
      setSkillScoresMap((prev) => ({ ...prev, ...scoresByProfile }));
      setShowcaseBadgesMap((prev) => ({ ...prev, ...badgesByProfile }));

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

  // Check if any filter is active
  const hasActiveFilters = Boolean(
    query.trim() ||
    category !== "All" ||
    minRating > 0 ||
    portfolioCategory ||
    availabilityOnly ||
    firmsOnly ||
    sortBy !== "best_match"
  );

  function resetFilters() {
    setQuery("");
    setCategory("All");
    setMinRating(0);
    setPortfolioCategory("");
    setAvailabilityOnly(false);
    setFirmsOnly(false);
    setSortBy("best_match");
  }

  // Filter and rank in memory
  const filtered = useMemo(() => {
    // 1. Filtering
    const matches = experts.filter((item) => {
      // Skill filter
      if (category !== "All") {
        const catLower = category.toLowerCase();
        const hasSkillInList = (item.skills || []).some(
          (s) => s.toLowerCase() === catLower
        );
        const hasSkillScore = (skillScoresMap[item.id] || []).some(
          (s) => s.skill.toLowerCase() === catLower
        );
        if (!hasSkillInList && !hasSkillScore) return false;
      }

      // Availability filter
      if (availabilityOnly) {
        if (!item.available_for_work) return false;
      }

      // Firms only filter
      if (firmsOnly) {
        const isFirm = item.account_type === "firm" || !!firmsMap[item.id];
        if (!isFirm) return false;
      }

      // Minimum rating filter
      if (minRating > 0) {
        const avg = item.rating_count > 0 ? item.rating_sum / item.rating_count : 0;
        if (avg < minRating || item.rating_count === 0) return false;
      }

      // Has portfolio in category
      if (portfolioCategory) {
        const cats = portfolioCatsMap[item.id];
        if (!cats || !cats.has(portfolioCategory)) return false;
      }

      // Text query match
      if (query.trim()) {
        const q = query.toLowerCase();
        const nameMatch = (item.display_name || "").toLowerCase().includes(q);
        const specMatch = (item.specialty || "").toLowerCase().includes(q);
        const bioMatch = (item.bio || "").toLowerCase().includes(q);
        const skillMatch = (item.skills || []).some((s) => s.toLowerCase().includes(q));
        const portfolio = portfoliosMap[item.id];
        const portTitleMatch = (portfolio?.title || "").toLowerCase().includes(q);
        const portCatMatch = (portfolio?.category || "").toLowerCase().includes(q);

        if (!nameMatch && !specMatch && !bioMatch && !skillMatch && !portTitleMatch && !portCatMatch) {
          return false;
        }
      }

      return true;
    });

    // 2. Ranking / Sorting
    function blendScore(item) {
      const avgRating = item.rating_count > 0 ? item.rating_sum / item.rating_count : 0;
      const ratingPts = avgRating * Math.min(item.rating_count || 0, 5) * 4;
      const completedPts = Math.min(item.completed_count || 0, 10) * 8;
      let completeness = 0;
      if (item.avatar_url) completeness += 10;
      if (item.bio && item.bio.length > 20) completeness += 15;
      if (item.specialty) completeness += 10;
      if (item.skills && item.skills.length > 0) completeness += 15;
      if (portfoliosMap[item.id]) completeness += 25;
      if (item.verification_status === "verified") completeness += 20;
      if (item.email_verified) completeness += 10;
      if (item.available_for_work) completeness += 10;
      return ratingPts + completedPts + completeness;
    }

    // Helper to get specific skill score
    function getExpertSkillScore(expertId, skillName) {
      const list = skillScoresMap[expertId] || [];
      const match = list.find((s) => s.skill.toLowerCase() === skillName.toLowerCase());
      return match ? { avg: parseFloat(match.avg_score), count: match.rating_count ?? match.ratings_count ?? 0 } : null;
    }

    return [...matches].sort((a, b) => {
      // Rule: with a skill filter on, rank by that skill's score
      if (category !== "All") {
        const scA = getExpertSkillScore(a.id, category);
        const scB = getExpertSkillScore(b.id, category);

        if (scA && scB) {
          if (scB.avg !== scA.avg) return scB.avg - scA.avg;
          return scB.count - scA.count;
        }
        if (scA && !scB) return -1; // rated expert first
        if (!scA && scB) return 1;
        // Neither has ratings for this skill: fallback to blend
        return blendScore(b) - blendScore(a);
      }

      // Explicit sort criteria
      if (sortBy === "rating") {
        const rA = a.rating_count > 0 ? a.rating_sum / a.rating_count : 0;
        const rB = b.rating_count > 0 ? b.rating_sum / b.rating_count : 0;
        if (rB !== rA) return rB - rA;
        return (b.rating_count || 0) - (a.rating_count || 0);
      }

      if (sortBy === "most_completed") {
        return (b.completed_count || 0) - (a.completed_count || 0);
      }

      if (sortBy === "newest") {
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      }

      // Default: best match (blend of rating, profile completeness, recent activity)
      // Experts with no ratings or portfolios still appear cleanly
      return blendScore(b) - blendScore(a);
    });
  }, [experts, query, category, minRating, portfolioCategory, availabilityOnly, firmsOnly, firmsMap, sortBy, skillScoresMap, portfoliosMap, portfolioCatsMap]);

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

      {/* Search and Filters Section */}
      <div className="space-y-4">
        {/* SearchSuggest Bar */}
        <div className="max-w-2xl">
          <SearchSuggest
            value={query}
            onChange={setQuery}
            categories={PORTFOLIO_CATEGORIES}
            software={SKILL_OPTIONS}
            onPickCategory={(cat) => {
              if (PORTFOLIO_CATEGORIES.includes(cat)) {
                setPortfolioCategory(cat);
              } else {
                setCategory(cat);
              }
            }}
          />
        </div>

        {/* Skill Category Filter Pills */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none items-center">
          <span className="text-[12px] text-inksoft font-medium uppercase tracking-wider shrink-0 mr-1 hidden sm:inline">
            Skill:
          </span>
          {["All", ...SKILL_OPTIONS].map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setCategory(opt)}
              className={`shrink-0 text-[12.5px] font-medium px-3 py-1.5 rounded-[8px] border transition-all min-h-[38px] ${
                category === opt
                  ? "bg-ink text-paper border-ink shadow-sm"
                  : "border-line text-inksoft hover:text-ink bg-surface hover:border-ink/40"
              }`}
            >
              {opt}
            </button>
          ))}
        </div>

        {/* Filter & Sort Controls */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {/* Portfolio Category Filter */}
          <div>
            <label htmlFor="portfolio-cat-select" className="block text-[11px] uppercase tracking-wider text-inksoft font-medium mb-1">
              Portfolio
            </label>
            <select
              id="portfolio-cat-select"
              value={portfolioCategory}
              onChange={(e) => setPortfolioCategory(e.target.value)}
              className="w-full h-11 px-3 rounded-[8px] border border-line text-[13px] text-ink bg-surface focus:outline-none focus:border-accent transition-colors"
            >
              <option value="">Any Portfolio</option>
              {PORTFOLIO_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Min Rating Filter */}
          <div>
            <label htmlFor="min-rating-select" className="block text-[11px] uppercase tracking-wider text-inksoft font-medium mb-1">
              Min Rating
            </label>
            <select
              id="min-rating-select"
              value={minRating}
              onChange={(e) => setMinRating(parseFloat(e.target.value))}
              className="w-full h-11 px-3 rounded-[8px] border border-line text-[13px] text-ink bg-surface focus:outline-none focus:border-accent transition-colors"
            >
              <option value="0">Any Rating</option>
              <option value="4.5">4.5+ Stars</option>
              <option value="4.0">4.0+ Stars</option>
              <option value="3.0">3.0+ Stars</option>
            </select>
          </div>

          {/* Sort By */}
          <div>
            <label htmlFor="sort-select" className="block text-[11px] uppercase tracking-wider text-inksoft font-medium mb-1">
              Sort By
            </label>
            <select
              id="sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full h-11 px-3 rounded-[8px] border border-line text-[13px] text-ink bg-surface focus:outline-none focus:border-accent transition-colors"
            >
              <option value="best_match">Best Match</option>
              <option value="rating">Highest Rating</option>
              <option value="most_completed">Most Completed</option>
              <option value="newest">Newest</option>
            </select>
          </div>

          {/* Availability & Firms Toggles */}
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => setAvailabilityOnly(!availabilityOnly)}
              className={`flex-1 h-11 px-3 rounded-[8px] border text-[13px] font-medium flex items-center justify-center gap-2 transition-all ${
                availabilityOnly
                  ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-500"
                  : "border-line bg-surface text-inksoft hover:text-ink hover:border-ink/40"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${availabilityOnly ? "bg-emerald-500" : "bg-inksoft/40"}`} />
              <span>Available</span>
            </button>
            <button
              type="button"
              onClick={() => setFirmsOnly(!firmsOnly)}
              className={`flex-1 h-11 px-3 rounded-[8px] border text-[13px] font-medium flex items-center justify-center gap-2 transition-all ${
                firmsOnly
                  ? "border-accent/60 bg-accent/10 text-accent"
                  : "border-line bg-surface text-inksoft hover:text-ink hover:border-ink/40"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${firmsOnly ? "bg-accent" : "bg-inksoft/40"}`} />
              <span>Firms only</span>
            </button>
          </div>
        </div>

        {/* Status & Reset Bar */}
        <div className="flex items-center justify-between text-[12.5px] text-inksoft pt-1">
          <span>
            Showing <strong className="text-ink font-mono">{filtered.length}</strong> {filtered.length === 1 ? "expert" : "experts"}
            {category !== "All" && (
              <span className="ml-1 text-accent">
                &bull; ranked by <strong className="font-semibold">{category}</strong> score
              </span>
            )}
          </span>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-accent hover:underline font-medium min-h-[44px] flex items-center"
            >
              Reset all filters
            </button>
          )}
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
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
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
            const expertScores = skillScoresMap[item.id] || [];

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
                        <Avatar tag={initials(item.display_name || "Expert")} size={52} src={item.avatar_url} />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={`/agents/${item.id}`}
                            className="font-display font-bold text-[17px] text-ink hover:text-accent transition-colors truncate"
                          >
                            {item.display_name || "Expert"}
                          </Link>
                          {item.email_verified && <VerifiedBadge verified={true} />}
                          {showcaseBadgesMap[item.id] && (
                            <span
                              className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border border-accent/40 text-accent bg-accent/10"
                              title={`Top 10 Showcase Winner (${showcaseBadgesMap[item.id].month_key})`}
                            >
                              <span aria-hidden="true">🏆</span> Top 10 · {showcaseBadgesMap[item.id].month_key}
                            </span>
                          )}
                          {item.verification_status === "verified" && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border border-emerald-500/30 text-emerald-500 bg-emerald-500/10">
                              <IconShieldCheck size={11} /> Verified
                            </span>
                          )}
                          {item.available_for_work && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-full border border-emerald-500/30 text-emerald-500 bg-emerald-500/10">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Available
                            </span>
                          )}
                        </div>

                        {/* Specialty / Headline */}
                        {item.specialty && (
                          <p className="text-[13px] text-accent font-medium truncate mt-0.5">
                            {item.specialty}
                          </p>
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

                    {/* Top 3 Skill Scores (using SkillScores component) */}
                    {expertScores.length > 0 && (
                      <SkillScores scores={expertScores} variant="compact" />
                    )}
                  </div>
                </div>

                {/* RIGHT: Featured Portfolio (Desktop) */}
                {portfolio && coverThumb ? (
                  <div className="hidden md:block w-72 shrink-0 self-center">
                    <div className="group block w-full text-left rounded-[10px] overflow-hidden border border-line bg-paperdim hover:border-accent/50 transition-all card-lift relative">
                      <div
                        onClick={() => setViewingPortfolio(portfolio)}
                        className="relative aspect-[16/10] bg-paperdim overflow-hidden cursor-pointer"
                      >
                        <img
                          src={coverThumb}
                          alt={portfolio.title || "Portfolio"}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10.5px] font-mono pointer-events-none">
                          {portfolioPages.length} {portfolioPages.length === 1 ? "page" : "pages"}
                        </span>
                        <div onClick={(e) => e.stopPropagation()} className="absolute top-2 right-2 z-10">
                          <VoteButton
                            itemId={portfolio.id}
                            ownerId={item.id}
                            user={user}
                            profile={currentUserProfile}
                            settings={settings}
                            initialVoted={myVotes[portfolio.id] || false}
                            onVoteChange={(v) => setMyVotes((prev) => ({ ...prev, [portfolio.id]: v }))}
                            variant="like"
                            showCount={true}
                          />
                        </div>
                      </div>
                      <div onClick={() => setViewingPortfolio(portfolio)} className="p-3 cursor-pointer">
                        <div className="font-display font-bold text-[13.5px] text-ink truncate group-hover:text-accent transition-colors">
                          {portfolio.title || "Portfolio"}
                        </div>
                        <div className="flex items-center justify-between text-[11.5px] text-inksoft mt-1">
                          <span className="truncate">{portfolio.category || "Design"}</span>
                          <span className="text-accent font-medium text-[11px] shrink-0 ml-2">
                            View pages →
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="hidden md:flex w-72 shrink-0 items-center justify-center border border-dashed border-line rounded-[10px] bg-paperdim/20 p-6 text-center text-inksoft self-stretch">
                    <span className="text-[12px] text-inksoft/70">No portfolio uploaded yet</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination: Load More */}
      {!loading && hasMore && (
        <div className="text-center pt-4">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="btn-press border border-line hover:border-accent text-ink hover:text-accent text-[13.5px] font-medium px-6 py-2.5 rounded-[8px] bg-surface transition-colors disabled:opacity-50 min-h-[44px]"
          >
            {loadingMore ? "Loading more experts…" : "Load more"}
          </button>
        </div>
      )}

      {/* Portfolio Viewer Modal */}
      {viewingPortfolio && (
        <PortfolioViewer
          item={viewingPortfolio}
          owner={{
            id: viewingPortfolio.profile_id,
            name: experts.find((e) => e.id === viewingPortfolio.profile_id)?.display_name,
          }}
          supabase={supabase}
          onClose={() => setViewingPortfolio(null)}
          voteButton={
            <VoteButton
              itemId={viewingPortfolio.id}
              ownerId={viewingPortfolio.profile_id}
              user={user}
              profile={currentUserProfile}
              settings={settings}
              initialVoted={myVotes[viewingPortfolio.id] || false}
              onVoteChange={(v) => setMyVotes((prev) => ({ ...prev, [viewingPortfolio.id]: v }))}
              size="sm"
              dark={true}
            />
          }
        />
      )}
    </div>
  );
}
