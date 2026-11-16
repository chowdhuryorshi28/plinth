"use client";
import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PORTFOLIO_CATEGORIES, storageUrl } from "../../lib/portfolio";
import ShowcaseCard from "../../components/ShowcaseCard";
import PortfolioViewer from "../../components/PortfolioViewer";
import VoteButton from "../../components/VoteButton";
import { Avatar, initials } from "../../components/ui";

const TABS = [
  { id: "top", label: "Top this month" },
  { id: "rising", label: "Rising" },
  { id: "category", label: "By category" },
  { id: "university", label: "By university" },
  { id: "hall", label: "Hall of fame" },
];

const PAGE_SIZE = 12;

function formatMonth(monthKey) {
  if (!monthKey) return "";
  const [y, m] = monthKey.split("-");
  const date = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export default function ShowcasePage() {
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState("top");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [universities, setUniversities] = useState([]);
  const [selectedUniversity, setSelectedUniversity] = useState("All");

  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [settings, setSettings] = useState(null);

  const [items, setItems] = useState([]);
  const [hallItems, setHallItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  const [myVotes, setMyVotes] = useState({});
  const [viewing, setViewing] = useState(null);

  // 1. Initial auth & settings load
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data?.user || null;
      setUser(u);
      if (u) {
        supabase
          .from("profiles")
          .select("id, email_verified, created_at, suspended_at, display_name, avatar_url")
          .eq("id", u.id)
          .single()
          .then(({ data: p }) => setProfile(p || null));
      }
    });

    supabase.rpc("get_showcase_settings").then(({ data }) => {
      setSettings(data || null);
    });

    supabase.rpc("get_showcase_universities").then(({ data }) => {
      if (Array.isArray(data)) setUniversities(data);
    });
  }, []);

  // 2. Fetch items on tab/category/university change
  useEffect(() => {
    fetchData(true);
  }, [activeTab, selectedCategory, selectedUniversity]);

  async function fetchData(reset = false) {
    if (reset) {
      setLoading(true);
      setError("");
    } else {
      setLoadingMore(true);
    }

    const currentOffset = reset ? 0 : items.length;

    try {
      if (activeTab === "hall") {
        const { data, error: err } = await supabase.rpc("get_showcase_hall", {
          p_limit: 24,
          p_offset: reset ? 0 : hallItems.length,
        });

        if (err) throw err;
        const res = data || [];
        setHallItems(reset ? res : [...hallItems, ...res]);
        setHasMore(res.length === 24);
      } else if (activeTab === "rising") {
        const { data, error: err } = await supabase.rpc("get_showcase_rising", {
          p_limit: PAGE_SIZE,
          p_offset: currentOffset,
        });

        if (err) throw err;
        const res = data || [];
        const next = reset ? res : [...items, ...res];
        setItems(next);
        setHasMore(res.length === PAGE_SIZE);
        loadMyVoteStatuses(res.map((r) => r.item_id));
      } else if (activeTab === "university") {
        const uni = selectedUniversity !== "All" ? selectedUniversity : null;
        const { data, error: err } = await supabase.rpc("get_showcase_by_university", {
          p_university: uni,
          p_month: null,
          p_limit: PAGE_SIZE,
          p_offset: currentOffset,
        });

        if (err) throw err;
        const res = data || [];
        const next = reset ? res : [...items, ...res];
        setItems(next);
        setHasMore(res.length === PAGE_SIZE);
        loadMyVoteStatuses(res.map((r) => r.item_id));
      } else {
        // "top" or "category"
        const cat = activeTab === "category" && selectedCategory !== "All" ? selectedCategory : null;
        const { data, error: err } = await supabase.rpc("get_showcase_top", {
          p_month: null,
          p_category: cat,
          p_limit: PAGE_SIZE,
          p_offset: currentOffset,
        });

        if (err) throw err;
        const res = data || [];
        const next = reset ? res : [...items, ...res];
        setItems(next);
        setHasMore(res.length === PAGE_SIZE);
        loadMyVoteStatuses(res.map((r) => r.item_id));
      }
    } catch (e) {
      console.error("Showcase fetch error:", e);
      setError("Unable to load showcase items. Please try again.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  // Batch load my vote statuses
  async function loadMyVoteStatuses(itemIds) {
    if (!itemIds || itemIds.length === 0) return;
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) return;

    const { data, error: voteErr } = await supabase.rpc("get_my_vote_status", {
      p_item_ids: itemIds,
    });

    if (!voteErr && Array.isArray(data)) {
      setMyVotes((prev) => {
        const next = { ...prev };
        data.forEach((row) => {
          next[row.item_id] = row.voted;
        });
        return next;
      });
    }
  }

  function handleVoteChange(itemId, isVoted) {
    setMyVotes((prev) => ({ ...prev, [itemId]: isVoted }));

    // Optimistically adjust weighted_votes in list
    setItems((prev) =>
      prev.map((it) => {
        if (it.item_id === itemId || it.id === itemId) {
          const current = parseInt(it.weighted_votes || 0, 10);
          const jury = profile?.verification_status === "verified" ? 5 : 1;
          const delta = isVoted ? jury : -jury;
          return {
            ...it,
            weighted_votes: Math.max(0, current + delta),
          };
        }
        return it;
      })
    );
  }

  // Hall of fame grouped by month
  const groupedHall = useMemo(() => {
    const map = {};
    hallItems.forEach((it) => {
      if (!map[it.month_key]) map[it.month_key] = [];
      map[it.month_key].push(it);
    });
    return map;
  }, [hallItems]);

  return (
    <div className="w-full min-h-screen bg-paper pb-20">
      {/* ── Hero Banner ── */}
      <section className="relative w-full border-b border-line overflow-hidden sheet bg-surface/50">
        <div className="max-w-7xl mx-auto px-5 md:px-8 py-12 md:py-16">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 font-mono text-[12px] text-accent border border-accent/30 bg-accentsoft px-3 py-1 rounded-full mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" aria-hidden="true"></span>
              Monthly Showcase
            </span>
            <h1 className="font-display font-extrabold text-[32px] sm:text-[42px] leading-tight text-ink break-words">
              Community Portfolio Showcase
            </h1>
            <p className="mt-3 text-[15px] sm:text-[17px] text-inksoft leading-relaxed">
              Vote for outstanding architecture and design portfolios. The top 10 pieces each month earn a spot in the Hall of Fame and a recognized badge.
            </p>
          </div>

          {/* Tab Navigation */}
          <div className="flex items-center gap-2 mt-8 overflow-x-auto no-scrollbar pb-1">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`btn-press shrink-0 text-[13px] font-medium px-4 py-2 rounded-[8px] border transition-colors ${
                    active
                      ? "bg-ink text-paper border-ink"
                      : "border-line text-inksoft hover:text-ink hover:border-line bg-paperdim"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Category Chips (Only visible in "category" tab) ── */}
      {activeTab === "category" && (
        <div className="border-b border-line bg-surface/80 sticky top-16 z-20 backdrop-blur">
          <div className="max-w-7xl mx-auto px-5 md:px-8 py-3 flex gap-2 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setSelectedCategory("All")}
              className={`shrink-0 text-[12.5px] font-medium px-3.5 py-1.5 rounded-full border transition-colors ${
                selectedCategory === "All"
                  ? "bg-accent text-white border-accent"
                  : "border-line text-inksoft hover:text-ink bg-paper"
              }`}
            >
              All Categories
            </button>
            {PORTFOLIO_CATEGORIES.map((c) => (
              <button
                key={c}
                onClick={() => setSelectedCategory(c)}
                className={`shrink-0 text-[12.5px] font-medium px-3.5 py-1.5 rounded-full border transition-colors ${
                  selectedCategory === c
                    ? "bg-accent text-white border-accent"
                    : "border-line text-inksoft hover:text-ink bg-paper"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── University Chips (Only visible in "university" tab) ── */}
      {activeTab === "university" && (
        <div className="border-b border-line bg-surface/80 sticky top-16 z-20 backdrop-blur">
          <div className="max-w-7xl mx-auto px-5 md:px-8 py-3 flex gap-2 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setSelectedUniversity("All")}
              className={`shrink-0 text-[12.5px] font-medium px-3.5 py-1.5 rounded-full border transition-colors ${
                selectedUniversity === "All"
                  ? "bg-accent text-white border-accent"
                  : "border-line text-inksoft hover:text-ink bg-paper"
              }`}
            >
              All Universities
            </button>
            {universities.map((u) => (
              <button
                key={u.university}
                onClick={() => setSelectedUniversity(u.university)}
                className={`shrink-0 text-[12.5px] font-medium px-3.5 py-1.5 rounded-full border transition-colors ${
                  selectedUniversity === u.university
                    ? "bg-accent text-white border-accent"
                    : "border-line text-inksoft hover:text-ink bg-paper"
                }`}
              >
                {u.university} ({u.expert_count})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Main Content Container ── */}
      <main className="max-w-7xl mx-auto px-5 md:px-8 py-8">
        {/* Error State */}
        {error && (
          <div className="mb-6 p-4 rounded-[10px] bg-red-500/10 border border-red-500/30 text-red-500 text-[13.5px] flex items-center justify-between gap-4">
            <span>{error}</span>
            <button
              onClick={() => fetchData(true)}
              className="text-ink font-semibold underline hover:no-underline text-[12.5px]"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div
                key={i}
                className="border border-line rounded-[14px] overflow-hidden h-[370px] animate-pulse bg-surface flex flex-col"
              >
                <div className="aspect-[420/297] bg-paperdim" />
                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="h-4 w-24 bg-paperdim rounded" />
                    <div className="h-5 w-3/4 bg-paperdim rounded" />
                  </div>
                  <div className="h-8 bg-paperdim rounded w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === "hall" ? (
          /* ── Hall of Fame List ── */
          Object.keys(groupedHall).length === 0 ? (
            <div className="border border-dashed border-line rounded-[14px] py-20 text-center text-inksoft bg-surface/50">
              <span className="text-[28px] block mb-2">🏆</span>
              <p className="text-[14.5px] font-medium text-ink">No Hall of Fame records yet</p>
              <p className="text-[13px] text-inksoft mt-1 max-w-sm mx-auto">
                Winners from each month are recorded automatically on the 1st of the following month.
              </p>
            </div>
          ) : (
            <div className="space-y-12">
              {Object.entries(groupedHall).map(([monthKey, winners]) => (
                <section key={monthKey} className="space-y-4">
                  <div className="flex items-center gap-3 border-b border-line pb-2">
                    <h2 className="font-display font-bold text-[20px] text-ink">
                      {formatMonth(monthKey)}
                    </h2>
                    <span className="font-mono text-[11.5px] text-inksoft bg-paperdim px-2.5 py-0.5 rounded-full border border-line">
                      {winners.length} winner{winners.length !== 1 ? "s" : ""}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                    {winners.map((w) => {
                      const thumb = w.snapshot_thumb ? storageUrl(supabase, w.snapshot_thumb) : "";
                      return (
                        <div
                          key={w.item_id + w.rank}
                          className="card-lift bg-surface border border-line rounded-[14px] overflow-hidden flex flex-col h-[340px] shadow-sm"
                        >
                          <div
                            onClick={() => {
                              setViewing({
                                id: w.item_id,
                                title: w.snapshot_title,
                                thumb_paths: [w.snapshot_thumb],
                              });
                            }}
                            className="relative aspect-[420/297] bg-paperdim cursor-pointer group overflow-hidden"
                          >
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={w.snapshot_title}
                                loading="lazy"
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-inksoft text-[12px]">
                                No preview
                              </div>
                            )}

                            <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-accent text-white font-mono text-[11px] font-bold shadow-md">
                              #{w.rank}
                            </span>
                          </div>

                          <div className="p-4 flex-1 flex flex-col justify-between">
                            <div>
                              <div className="font-mono text-[11.5px] text-inksoft mb-1">
                                {w.weighted_votes} votes
                              </div>
                              <h3
                                onClick={() => {
                                  setViewing({
                                    id: w.item_id,
                                    title: w.snapshot_title,
                                    thumb_paths: [w.snapshot_thumb],
                                  });
                                }}
                                className="font-display font-bold text-[14.5px] text-ink line-clamp-2 cursor-pointer hover:text-accent transition-colors"
                              >
                                {w.snapshot_title}
                              </h3>
                            </div>

                            <Link
                              href={`/agents/${w.owner_id}`}
                              className="pt-3 border-t border-line flex items-center gap-2 group/owner"
                            >
                              <Avatar tag={initials(w.owner_name)} size={22} />
                              <span className="text-[12.5px] text-ink font-medium truncate group-hover/owner:text-accent transition-colors">
                                {w.owner_name}
                              </span>
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )
        ) : items.length === 0 ? (
          /* ── Empty State ── */
          <div className="border border-dashed border-line rounded-[14px] py-20 text-center text-inksoft bg-surface/50">
            <span className="text-[28px] block mb-2">🎨</span>
            <p className="text-[14.5px] font-medium text-ink">No portfolio pieces found</p>
            <p className="text-[13px] text-inksoft mt-1 max-w-sm mx-auto">
              {activeTab === "rising"
                ? "Rising pieces will appear here as newer portfolios gain community votes."
                : activeTab === "university"
                ? "No portfolios found for this university yet."
                : "No pieces available in this category yet. Be the first to share your work!"}
            </p>
          </div>
        ) : (
          /* ── Grid of Showcase Cards ── */
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {items.map((item, index) => {
              const itemId = item.item_id || item.id;
              const rankNumber = activeTab === "top" ? (item.rank ? Number(item.rank) : index + 1) : null;
              const voteScore = activeTab === "rising" ? item.votes_7d : item.weighted_votes;

              return (
                <ShowcaseCard
                  key={itemId}
                  item={item}
                  rank={rankNumber}
                  voteCount={voteScore}
                  voted={myVotes[itemId] || false}
                  user={user}
                  profile={profile}
                  settings={settings}
                  supabase={supabase}
                  onOpen={(it) => setViewing(it)}
                  onVoteChange={(v) => handleVoteChange(itemId, v)}
                />
              );
            })}
          </div>
        )}

        {/* ── Load More Button ── */}
        {hasMore && !loading && (
          <div className="mt-10 flex justify-center">
            <button
              onClick={() => fetchData(false)}
              disabled={loadingMore}
              className="btn-press border border-line bg-surface hover:bg-paperdim text-ink text-[13.5px] font-medium px-6 py-2.5 rounded-[10px] transition-colors disabled:opacity-50"
            >
              {loadingMore ? "Loading more…" : "Load more"}
            </button>
          </div>
        )}
      </main>

      {/* ── Modal Portfolio Viewer with VoteButton ── */}
      {viewing && (
        <PortfolioViewer
          item={viewing}
          owner={{
            id: viewing.owner_id,
            name: viewing.owner_name,
          }}
          supabase={supabase}
          onClose={() => setViewing(null)}
          voteButton={
            <VoteButton
              itemId={viewing.item_id || viewing.id}
              ownerId={viewing.owner_id}
              user={user}
              profile={profile}
              settings={settings}
              initialVoted={myVotes[viewing.item_id || viewing.id] || false}
              onVoteChange={(v) => handleVoteChange(viewing.item_id || viewing.id, v)}
              size="sm"
              dark={true}
            />
          }
        />
      )}
    </div>
  );
}
