"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { storageUrl } from "../../../lib/portfolio";
import { Avatar, initials, IconStar, VerifiedBadge } from "../../../components/ui";
import { startOrOpenThread } from "../../../lib/chat";

function formatMonth(monthKey) {
  if (!monthKey) return "";
  const [y, m] = monthKey.split("-");
  const date = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export default function TalentRadarPage() {
  const supabase = createClient();
  const router = useRouter();

  const [user, setUser] = useState(undefined);
  const [firm, setFirm] = useState(null);
  const [isVerifiedFirm, setIsVerifiedFirm] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const [winners, setWinners] = useState([]);
  const [universities, setUniversities] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedUni, setSelectedUni] = useState("");
  const [availableMonths, setAvailableMonths] = useState([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [invitingId, setInvitingId] = useState(null);

  // 1. Verify user is a verified firm
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const u = data?.user || null;
      setUser(u);

      if (!u) {
        setCheckingAuth(false);
        return;
      }

      // Check firm record
      const { data: fData } = await supabase
        .from("firms")
        .select("*")
        .eq("profile_id", u.id)
        .maybeSingle();

      const { data: pData } = await supabase
        .from("profiles")
        .select("verification_status, account_type")
        .eq("id", u.id)
        .maybeSingle();

      setFirm(fData);

      const isVerified =
        fData?.verification_status === "verified" ||
        (pData?.account_type === "firm" && pData?.verification_status === "verified");

      setIsVerifiedFirm(isVerified);
      setCheckingAuth(false);

      if (isVerified) {
        loadUniversities();
        loadTalent(null, null);
      }
    });
  }, []);

  async function loadUniversities() {
    const { data } = await supabase.rpc("get_showcase_universities");
    if (Array.isArray(data)) {
      setUniversities(data);
    }
  }

  async function loadTalent(month, uni) {
    setLoading(true);
    setError("");

    try {
      const { data, error: err } = await supabase.rpc("get_talent_radar_winners", {
        p_month: month || null,
        p_university: uni || null,
        p_limit: 60,
      });

      if (err) throw err;
      const list = data || [];
      setWinners(list);

      // Extract unique months for filter
      const months = Array.from(new Set(list.map((w) => w.month_key))).filter(Boolean);
      setAvailableMonths((prev) => Array.from(new Set([...prev, ...months])));
    } catch (e) {
      console.error("Talent Radar load error:", e);
      setError("Unable to load talent radar data. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleFilterChange(m, u) {
    setSelectedMonth(m);
    setSelectedUni(u);
    loadTalent(m, u);
  }

  /* 
    HOOK: "Invite to project"
    Marked hook for future direct project invitation modal.
    Currently initiates a direct message thread with the expert.
  */
  async function handleInvite(expertId) {
    if (!user) return;
    setInvitingId(expertId);

    try {
      const threadId = await startOrOpenThread(supabase, {
        currentUserId: user.id,
        otherUserId: expertId,
        project: null,
      });

      if (threadId) {
        router.push(`/messages/${threadId}`);
      }
    } catch (e) {
      console.error("Error initiating conversation:", e);
      router.push(`/agents/${expertId}`);
    } finally {
      setInvitingId(null);
    }
  }

  if (checkingAuth) {
    return (
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-20 text-center text-inksoft text-[14px]">
        Checking firm authorization…
      </div>
    );
  }

  // Not signed in
  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-5 py-20 text-center">
        <div className="border border-line rounded-[14px] bg-surface p-8 space-y-4">
          <span className="text-[32px] block">🏢</span>
          <h1 className="font-display font-extrabold text-[24px] text-ink">
            Firm Talent Radar
          </h1>
          <p className="text-[14px] text-inksoft max-w-md mx-auto">
            Please log in with your verified architecture firm account to access the monthly talent radar and competition shortlists.
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="btn-press inline-flex items-center justify-center h-10 px-6 rounded-[10px] bg-ink text-paper text-[13.5px] font-medium hover:bg-accent transition-colors"
            >
              Log in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Signed in but NOT a verified firm
  if (!isVerifiedFirm) {
    return (
      <div className="max-w-2xl mx-auto px-5 py-16 text-center">
        <div className="border border-line rounded-[14px] bg-surface p-8 md:p-10 space-y-5">
          <div className="w-12 h-12 rounded-full bg-accent/10 border border-accent/20 text-accent flex items-center justify-center mx-auto text-[22px]">
            🏢
          </div>
          <h1 className="font-display font-extrabold text-[24px] text-ink">
            Verified Firm Access Only
          </h1>
          <p className="text-[14px] text-inksoft leading-relaxed max-w-lg mx-auto">
            Talent Radar is an exclusive tool for verified architecture and design practices. It provides ready shortlists of monthly showcase winners, university filtering, and direct project recruitment.
          </p>

          <div className="bg-paperdim rounded-[10px] p-4 border border-line text-left text-[13px] space-y-2 max-w-md mx-auto">
            <div className="flex items-center gap-2 text-ink">
              <span className="text-emerald-500 font-bold">✓</span>
              <span>Curated monthly showcase winners and rising stars</span>
            </div>
            <div className="flex items-center gap-2 text-ink">
              <span className="text-emerald-500 font-bold">✓</span>
              <span>Filter top portfolios by Bangladesh universities</span>
            </div>
            <div className="flex items-center gap-2 text-ink">
              <span className="text-emerald-500 font-bold">✓</span>
              <span>Direct outreach and project collaboration hooks</span>
            </div>
          </div>

          <div className="pt-3 flex flex-wrap gap-3 justify-center">
            <Link
              href="/firm/edit"
              className="btn-press inline-flex items-center justify-center h-10 px-6 rounded-[10px] bg-accent text-white text-[13.5px] font-medium hover:bg-accent/85 transition-colors"
            >
              Verify Your Firm Profile
            </Link>
            <Link
              href="/showcase"
              className="btn-press inline-flex items-center justify-center h-10 px-5 rounded-[10px] border border-line text-ink text-[13.5px] font-medium hover:bg-paperdim transition-colors"
            >
              Browse Public Showcase
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Authorized verified firm view
  return (
    <div className="w-full min-h-screen bg-paper pb-20">
      {/* ── Header ── */}
      <section className="border-b border-line bg-surface/50 py-10 md:py-12">
        <div className="max-w-7xl mx-auto px-5 md:px-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 font-mono text-[11.5px] text-emerald-500 border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 rounded-full mb-3">
                <span>✓ Verified Firm Portal</span>
              </div>
              <h1 className="font-display font-extrabold text-[28px] sm:text-[34px] text-ink">
                Talent Radar
              </h1>
              <p className="text-[14px] text-inksoft mt-1.5 max-w-2xl">
                Direct shortlist of community-voted architects and students from monthly showcase competitions. Filter by university and recruit talent for upcoming projects.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Link
                href="/showcase"
                className="btn-press inline-flex items-center h-9 px-4 rounded-[8px] border border-line text-ink text-[13px] font-medium hover:bg-paperdim transition-colors"
              >
                Public Showcase &rarr;
              </Link>
            </div>
          </div>

          {/* ── Filter Bar ── */}
          <div className="mt-8 flex flex-wrap items-center gap-3 pt-6 border-t border-line">
            {/* Month Filter */}
            <select
              value={selectedMonth}
              onChange={(e) => handleFilterChange(e.target.value, selectedUni)}
              className="h-9 px-3 rounded-[8px] border border-line text-[13px] text-ink bg-paper focus:outline-none focus:border-accent"
            >
              <option value="">All Winner Months</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonth(m)}
                </option>
              ))}
            </select>

            {/* University Filter */}
            <select
              value={selectedUni}
              onChange={(e) => handleFilterChange(selectedMonth, e.target.value)}
              className="h-9 px-3 rounded-[8px] border border-line text-[13px] text-ink bg-paper focus:outline-none focus:border-accent max-w-[260px] truncate"
            >
              <option value="">All Universities</option>
              {universities.map((u) => (
                <option key={u.university} value={u.university}>
                  {u.university} ({u.expert_count})
                </option>
              ))}
            </select>

            {(selectedMonth || selectedUni) && (
              <button
                onClick={() => handleFilterChange("", "")}
                className="text-[12.5px] text-accent hover:underline font-medium px-2"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ── Main Radar List ── */}
      <main className="max-w-7xl mx-auto px-5 md:px-8 py-8">
        {error && (
          <div className="p-4 rounded-[10px] bg-red-500/10 border border-red-500/30 text-red-500 text-[13.5px] mb-6">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="border border-line rounded-[14px] bg-surface h-[380px] animate-pulse overflow-hidden"
              />
            ))}
          </div>
        ) : winners.length === 0 ? (
          <div className="border border-dashed border-line rounded-[14px] py-20 text-center text-inksoft bg-surface/50">
            <span className="text-[32px] block mb-2">🎯</span>
            <p className="text-[15px] font-medium text-ink">No talent radar records found</p>
            <p className="text-[13px] text-inksoft mt-1 max-w-md mx-auto">
              {selectedUni || selectedMonth
                ? "No winners match the selected university or month filter."
                : "Top monthly winners will automatically populate here as months close."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {winners.map((w) => {
              const thumbUrl = w.snapshot_thumb ? storageUrl(supabase, w.snapshot_thumb) : "";

              return (
                <div
                  key={w.winner_id}
                  className="card-lift bg-surface border border-line rounded-[14px] overflow-hidden flex flex-col shadow-sm hover:border-accent/40 transition-colors"
                >
                  {/* Winning Piece Header */}
                  <div className="relative aspect-[16/9] bg-paperdim overflow-hidden">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={w.snapshot_title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-inksoft text-[12px]">
                        No preview
                      </div>
                    )}

                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-full bg-accent text-white font-mono text-[11px] font-bold shadow-md">
                        #{w.rank}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-black/75 backdrop-blur-sm text-white font-mono text-[11px] shadow-md">
                        {formatMonth(w.month_key)}
                      </span>
                    </div>
                  </div>

                  {/* Body: Expert Details */}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div>
                        <span className="text-[11px] font-mono uppercase tracking-wider text-inksoft block mb-1">
                          Winning Portfolio
                        </span>
                        <h3 className="font-display font-bold text-[15.5px] text-ink line-clamp-1">
                          {w.snapshot_title}
                        </h3>
                      </div>

                      {/* Expert Info */}
                      <div className="pt-3 border-t border-line flex items-start gap-3">
                        <Avatar tag={initials(w.owner_name)} size={38} src={w.avatar_url} />
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/agents/${w.owner_id}`}
                            className="font-display font-semibold text-[14.5px] text-ink hover:text-accent transition-colors truncate block"
                          >
                            {w.owner_name}
                          </Link>
                          {w.specialty && (
                            <p className="text-[12.5px] text-accent truncate">{w.specialty}</p>
                          )}
                          {w.university && (
                            <p className="text-[12px] text-inksoft truncate mt-0.5" title={w.university}>
                              🎓 {w.university}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Stats */}
                      <div className="grid grid-cols-2 gap-2 bg-paperdim rounded-[8px] p-2.5 border border-line text-[11.5px] font-mono">
                        <div>
                          <span className="text-inksoft block">Rating</span>
                          <span className="text-ink font-semibold inline-flex items-center gap-1">
                            <IconStar size={12} className="text-[var(--amber,#D7A354)]" />
                            {w.rating_avg || "New"}
                          </span>
                        </div>
                        <div>
                          <span className="text-inksoft block">Weighted votes</span>
                          <span className="text-ink font-semibold">{w.weighted_votes}</span>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="pt-3 border-t border-line flex gap-2">
                      <Link
                        href={`/agents/${w.owner_id}`}
                        className="btn-press flex-1 inline-flex items-center justify-center h-9 rounded-[8px] border border-line text-ink text-[12.5px] font-medium hover:bg-paperdim transition-colors"
                      >
                        View Profile
                      </Link>

                      {/* 
                        HOOK: "Invite to project"
                        Marked hook for future direct project invitation modal.
                      */}
                      <button
                        type="button"
                        onClick={() => handleInvite(w.owner_id)}
                        disabled={invitingId === w.owner_id}
                        className="btn-press flex-1 inline-flex items-center justify-center h-9 rounded-[8px] bg-ink text-paper text-[12.5px] font-medium hover:bg-accent transition-colors disabled:opacity-50"
                      >
                        {invitingId === w.owner_id ? "Opening…" : "Invite / Message"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
