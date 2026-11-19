"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";

/*
  VoteButton / LikeButton — reusable vote & like button for Showcase & Portfolios.

  Props:
    itemId       uuid      — portfolio_items.id
    ownerId      uuid      — piece owner's profile id
    user         object    — supabase auth user (null = not signed in)
    profile      object    — caller's profile row (email_verified, suspended_at, created_at)
    settings     object    — { vote_min_account_days, vote_daily_limit } from get_showcase_settings()
    initialVoted boolean   — whether the caller already voted
    voteCount    number    — current vote/like count
    onVoteChange fn(voted) — called after a successful cast or remove
    variant      "like"|"vote"|"pill"|"icon" — styling mode (default "like")
    size         "sm"|"md"|"lg"
    dark         boolean
    showCount    boolean
*/

export function HeartIcon({ size = 16, filled = false, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? "0" : "2"}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );
}

const ADMIN_EMAILS = ["2109026.doa.ruet@gmail.com", "screwedone7@gmail.com"];

function checkIsAdmin(user, profile) {
  if (!user) return false;
  if (user.email && ADMIN_EMAILS.includes(user.email.toLowerCase())) return true;
  if (profile?.account_type === "admin" || profile?.role === "admin") return true;
  if (profile?.agent_code?.startsWith("AG-ADMIN")) return true;
  return false;
}

function getDisabledReason(user, profile, settings, ownerId) {
  if (!user) return "Sign in to like";
  if (user.id === ownerId) return null; // handled separately (own piece)

  // Admins are always eligible to vote and test
  if (checkIsAdmin(user, profile)) return null;

  if (profile?.suspended_at) return "Account suspended";

  // Check email verification: either on profile or on Supabase auth user object
  const isVerified = Boolean(
    profile?.email_verified ||
    user?.email_confirmed_at ||
    user?.confirmed_at
  );
  if (!isVerified) return "Verify your email to vote";

  // Check account age only if configured > 0
  const minDays = parseInt(settings?.vote_min_account_days ?? 0, 10);
  if (minDays > 0 && profile?.created_at) {
    const ageMs = Date.now() - new Date(profile.created_at).getTime();
    if (ageMs < minDays * 86400000) return `Account must be ${minDays}+ days old`;
  }

  return null;
}

export default function VoteButton({
  itemId,
  ownerId,
  user,
  profile,
  settings,
  initialVoted = false,
  voteCount = null,
  onVoteChange,
  variant = "like", // "like" | "vote" | "pill" | "icon"
  size = "md",
  dark = false,
  showCount = true,
}) {
  const supabase = createClient();
  const [voted, setVoted] = useState(initialVoted);
  const [count, setCount] = useState(voteCount);
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState("");
  const [popping, setPopping] = useState(false);
  const tipRef = useRef(null);

  // Sync when parent updates initialVoted or voteCount
  useEffect(() => { setVoted(initialVoted); }, [initialVoted]);
  useEffect(() => { setCount(voteCount); }, [voteCount]);

  // Dismiss tooltip on outside click or timer
  useEffect(() => {
    if (!tip) return;
    const timer = setTimeout(() => setTip(""), 4000);
    function dismiss(e) {
      if (tipRef.current && !tipRef.current.contains(e.target)) setTip("");
    }
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("touchstart", dismiss);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", dismiss);
      document.removeEventListener("touchstart", dismiss);
    };
  }, [tip]);

  const isOwner = user && user.id === ownerId;

  // Own piece view
  if (isOwner) {
    if (variant === "icon" || variant === "like") {
      return (
        <span
          title="Your portfolio piece"
          className="inline-flex items-center gap-1.5 text-[11px] text-white/70 bg-black/45 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/15 select-none"
        >
          <HeartIcon size={13} filled className="text-white/40" />
          {count != null && <span className="font-mono">{count}</span>}
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium px-3 py-1.5 rounded-[8px] select-none ${
          dark ? "border border-white/20 text-white/50 bg-white/5" : "border border-line/60 text-inksoft bg-transparent"
        }`}
      >
        <HeartIcon size={13} filled className="opacity-40" />
        Your piece
      </span>
    );
  }

  const disabledReason = getDisabledReason(user, profile, settings, ownerId);

  async function handleClick(e) {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    if (busy) return;

    if (!user) {
      setTip("Sign in to like & vote");
      return;
    }

    if (disabledReason) {
      setTip(disabledReason);
      return;
    }

    const nextVoted = !voted;
    const juryWeight = profile?.verification_status === "verified" ? 5 : 1;
    const delta = nextVoted ? juryWeight : -juryWeight;

    // Optimistic UI updates
    setVoted(nextVoted);
    if (count != null) {
      setCount((prev) => Math.max(0, (parseInt(prev, 10) || 0) + delta));
    }
    if (nextVoted) {
      setPopping(true);
      setTimeout(() => setPopping(false), 350);
    }

    setBusy(true);
    setTip("");

    try {
      if (nextVoted) {
        // 1. Try cast_vote RPC
        const { data, error } = await supabase.rpc("cast_vote", { p_item_id: itemId });
        if (!error && data?.ok) {
          onVoteChange?.(true);
          return;
        }

        // 2. Direct insert fallback
        const monthKey = new Date().toISOString().slice(0, 7);
        const { error: directErr } = await supabase.from("portfolio_votes").insert({
          item_id: itemId,
          voter_id: user.id,
          month_key: monthKey,
          weight: juryWeight,
        });

        if (!directErr) {
          onVoteChange?.(true);
          return;
        }

        // Both failed — revert optimistic
        setVoted(false);
        if (count != null) setCount((prev) => Math.max(0, (parseInt(prev, 10) || 0) - delta));

        if (directErr?.message?.includes("permission denied") || error?.message?.includes("permission denied")) {
          setTip("SQL migration needed: run supabase/showcase-and-deals-fix.sql in Supabase");
        } else {
          setTip(friendlyReason(data?.reason) || directErr?.message || error?.message || "Could not like this piece");
        }
      } else {
        // 1. Try remove_vote RPC
        const { data, error } = await supabase.rpc("remove_vote", { p_item_id: itemId });
        if (!error && data?.ok) {
          onVoteChange?.(false);
          return;
        }

        // 2. Direct delete fallback
        const { error: directErr } = await supabase
          .from("portfolio_votes")
          .delete()
          .eq("item_id", itemId)
          .eq("voter_id", user.id);

        if (!directErr) {
          onVoteChange?.(false);
          return;
        }

        // Both failed — revert optimistic
        setVoted(true);
        if (count != null) setCount((prev) => Math.max(0, (parseInt(prev, 10) || 0) - delta));

        if (directErr?.message?.includes("permission denied") || error?.message?.includes("permission denied")) {
          setTip("SQL migration needed: run supabase/showcase-and-deals-fix.sql in Supabase");
        } else {
          setTip(friendlyReason(data?.reason) || directErr?.message || error?.message || "Could not remove like");
        }
      }
    } catch (err) {
      console.warn("Vote error:", err);
      setVoted(!nextVoted);
      if (count != null) setCount((prev) => Math.max(0, (parseInt(prev, 10) || 0) - delta));
      setTip("Network error — please try again");
    } finally {
      setBusy(false);
    }
  }

  // Floating card like icon pill
  if (variant === "icon" || variant === "like") {
    return (
      <div ref={tipRef} className="relative inline-flex items-center">
        <button
          type="button"
          onClick={handleClick}
          disabled={busy}
          aria-label={voted ? "Unlike piece" : "Like piece"}
          className={`group/like flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1 rounded-full backdrop-blur-md transition-all duration-200 select-none ${
            voted
              ? "bg-accent text-white shadow-lg shadow-accent/40 border border-accent ring-1 ring-white/20"
              : "bg-black/60 hover:bg-black/85 text-white/90 hover:text-white border border-white/20 hover:border-accent/60 shadow-sm"
          } ${popping ? "scale-110" : "scale-100 hover:scale-105"}`}
        >
          <HeartIcon
            size={14}
            filled={voted}
            className={`transition-transform duration-200 ${
              voted
                ? "text-white fill-white scale-110"
                : "text-white/90 group-hover/like:scale-110 group-hover/like:text-accent"
            }`}
          />
          {showCount && count != null && (
            <span className="font-mono text-[11px] sm:text-[11.5px] font-semibold leading-none">
              {count}
            </span>
          )}
        </button>

        {tip && (
          <div className="absolute top-full mt-2 right-0 z-50 text-[11px] text-white bg-black/95 border border-white/20 rounded-[8px] px-3 py-1.5 shadow-2xl backdrop-blur-md whitespace-nowrap animate-in fade-in zoom-in-95">
            {tip}
          </div>
        )}
      </div>
    );
  }

  // Standard Button (Modal Viewer & other pages)
  const h = size === "sm" ? "h-8 px-3 text-[12px]" : "h-9 px-3.5 text-[13px]";
  const iconSz = size === "sm" ? 14 : 15;

  return (
    <div ref={tipRef} className="relative inline-flex flex-col items-end">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        aria-label={voted ? "Remove like" : "Like piece"}
        className={`btn-press inline-flex items-center gap-1.5 ${h} rounded-[8px] font-semibold transition-all duration-200 ${
          voted
            ? "bg-accent text-white border border-accent shadow-md shadow-accent/30 hover:bg-accent/85"
            : dark
            ? "border border-white/25 text-white bg-white/10 hover:bg-white/20 hover:border-accent hover:text-accent"
            : "border border-line text-ink bg-surface hover:border-accent hover:text-accent"
        } ${popping ? "scale-105" : ""}`}
      >
        <HeartIcon size={iconSz} filled={voted} className={voted ? "text-white fill-white" : ""} />
        <span>{busy ? "…" : voted ? "Liked" : "Like"}</span>
        {showCount && count != null && (
          <span className={`font-mono text-[11px] px-1.5 py-0.2 rounded-full ${voted ? "bg-white/20" : "bg-black/10 dark:bg-white/10"}`}>
            {count}
          </span>
        )}
      </button>

      {tip && (
        <span className="absolute top-full mt-1.5 right-0 z-50 text-[11.5px] text-ink bg-surface border border-line rounded-[8px] px-3 py-1.5 shadow-xl whitespace-nowrap max-w-[260px] text-right">
          {tip}
        </span>
      )}
    </div>
  );
}

function friendlyReason(reason) {
  const MAP = {
    not_authenticated:   "Sign in to like & vote",
    email_not_verified:  "Verify your email to vote",
    account_too_new:     "Account must be 3+ days old",
    voter_suspended:     "Your account is suspended",
    item_not_found:      "Piece not found",
    item_not_eligible:   "This piece is not available for voting",
    item_disqualified:   "This piece has been disqualified",
    own_piece:           "You can't vote for your own piece",
    owner_suspended:     "Owner's account is suspended",
    owner_disqualified:  "This owner has been disqualified",
    daily_limit_reached: "You've reached today's vote limit",
    already_voted:       "You already voted for this piece this month",
    no_active_vote:      "No active vote to remove",
  };
  return MAP[reason] || reason || null;
}
