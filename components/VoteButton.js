"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";

/*
  VoteButton — reusable vote button for Showcase.

  Props:
    itemId      uuid     — portfolio_items.id
    ownerId     uuid     — piece owner's profile id
    user        object   — supabase auth user (null = not signed in)
    profile     object   — caller's profile row (email_verified, suspended_at, created_at)
    settings    object   — { vote_min_account_days, vote_daily_limit } from get_showcase_settings()
    initialVoted boolean — whether the caller already voted this month
    onVoteChange fn(voted) — called after a successful cast or remove
    size        "sm"|"md" — compact (card) vs normal (viewer)
*/

function ThumbUpIcon({ size = 15, filled = false }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 9V5a3 3 0 00-6 0v4H5a2 2 0 00-2 2l1 9a2 2 0 002 2h11a2 2 0 002-2V11a2 2 0 00-2-2h-3z" />
      <path d="M9 22V12" />
    </svg>
  );
}

function getDisabledReason(user, profile, settings, ownerId) {
  if (!user) return "Sign in to vote";
  if (user.id === ownerId) return null; // handled separately (hide)
  if (!profile) return "Loading…";
  if (!profile.email_verified) return "Verify your email to vote";
  if (profile.suspended_at) return "Account suspended";
  const minDays = parseInt(settings?.vote_min_account_days ?? 3, 10);
  const ageMs = Date.now() - new Date(profile.created_at).getTime();
  if (ageMs < minDays * 86400000) return `Account must be ${minDays}+ days old`;
  return null; // eligible — may still hit daily limit on cast
}

export default function VoteButton({
  itemId,
  ownerId,
  user,
  profile,
  settings,
  initialVoted = false,
  onVoteChange,
  size = "md",
  dark = false,
}) {
  const supabase = createClient();
  const [voted, setVoted] = useState(initialVoted);
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState("");
  const tipRef = useRef(null);

  // sync when parent updates initialVoted (e.g. after navigating)
  useEffect(() => { setVoted(initialVoted); }, [initialVoted]);

  // dismiss tooltip on outside click
  useEffect(() => {
    if (!tip) return;
    function dismiss(e) {
      if (tipRef.current && !tipRef.current.contains(e.target)) setTip("");
    }
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("touchstart", dismiss);
    return () => {
      document.removeEventListener("mousedown", dismiss);
      document.removeEventListener("touchstart", dismiss);
    };
  }, [tip]);

  // Own piece — render nothing (muted "Your piece" label)
  if (user && user.id === ownerId) {
    return (
      <span className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium px-3 py-1.5 rounded-[8px] select-none ${
        dark ? "border border-white/20 text-white/50 bg-white/5" : "border border-line/60 text-inksoft bg-transparent"
      }`}>
        <ThumbUpIcon size={12} />
        Your piece
      </span>
    );
  }

  const disabledReason = getDisabledReason(user, profile, settings, ownerId);
  const isDisabled = !!disabledReason || busy;

  const h = size === "sm" ? "h-8 px-3 text-[12.5px]" : "h-9 px-3.5 text-[13px]";
  const iconSz = size === "sm" ? 13 : 14;

  async function handleClick() {
    if (busy) return;

    // Not signed in → redirect hint
    if (!user) {
      setTip("Sign in to vote");
      return;
    }

    // Client-side eligibility (server will also enforce)
    if (disabledReason) {
      setTip(disabledReason);
      return;
    }

    setBusy(true);
    setTip("");
    try {
      if (voted) {
        const { data, error } = await supabase.rpc("remove_vote", { p_item_id: itemId });
        if (error) { setTip("Could not remove vote — try again"); return; }
        if (data?.ok) {
          setVoted(false);
          onVoteChange?.(false);
        } else {
          setTip(friendlyReason(data?.reason) || "Could not remove vote");
        }
      } else {
        const { data, error } = await supabase.rpc("cast_vote", { p_item_id: itemId });
        if (error) { setTip("Could not cast vote — try again"); return; }
        if (data?.ok) {
          setVoted(true);
          onVoteChange?.(true);
        } else {
          setTip(friendlyReason(data?.reason) || "Could not cast vote");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  // Voted state
  if (voted) {
    return (
      <div ref={tipRef} className="relative inline-flex flex-col items-end">
        <button
          type="button"
          onClick={handleClick}
          disabled={busy}
          aria-label="Remove vote"
          className={`btn-press inline-flex items-center gap-1.5 ${h} rounded-[8px] font-medium transition-colors
            bg-accent text-white border border-accent hover:bg-accent/85 disabled:opacity-50`}
        >
          <ThumbUpIcon size={iconSz} filled />
          {busy ? "…" : "Voted"}
        </button>
        {tip && (
          <span className="absolute top-full mt-1.5 right-0 z-50 text-[11.5px] text-ink bg-surface border border-line rounded-[6px] px-2.5 py-1.5 shadow-lg whitespace-nowrap max-w-[220px] text-right">
            {tip}
          </span>
        )}
      </div>
    );
  }

  // Disabled (ineligible)
  if (isDisabled && disabledReason) {
    return (
      <div ref={tipRef} className="relative inline-flex flex-col items-end">
        <button
          type="button"
          onClick={() => setTip(disabledReason)}
          aria-label={disabledReason}
          className={`btn-press inline-flex items-center gap-1.5 ${h} rounded-[8px] font-medium transition-colors
            ${dark ? "border border-white/15 text-white/40 bg-white/5" : "border border-line text-inksoft bg-transparent"} opacity-50 cursor-not-allowed`}
        >
          <ThumbUpIcon size={iconSz} />
          Vote
        </button>
        {tip && (
          <span className="absolute top-full mt-1.5 right-0 z-50 text-[11.5px] text-ink bg-surface border border-line rounded-[6px] px-2.5 py-1.5 shadow-lg whitespace-nowrap max-w-[220px] text-right">
            {tip}
          </span>
        )}
      </div>
    );
  }

  // Normal (eligible, not voted)
  return (
    <div ref={tipRef} className="relative inline-flex flex-col items-end">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        aria-label="Vote for this piece"
        className={`btn-press inline-flex items-center gap-1.5 ${h} rounded-[8px] font-medium transition-colors
          ${dark ? "border border-white/20 text-white hover:border-accent hover:text-accent bg-transparent" : "border border-line text-ink bg-transparent hover:border-accent hover:text-accent"} disabled:opacity-50`}
      >
        <ThumbUpIcon size={iconSz} />
        {busy ? "…" : "Vote"}
      </button>
      {tip && (
        <span className="absolute top-full mt-1.5 right-0 z-50 text-[11.5px] text-ink bg-surface border border-line rounded-[6px] px-2.5 py-1.5 shadow-lg whitespace-nowrap max-w-[220px] text-right">
          {tip}
        </span>
      )}
    </div>
  );
}

function friendlyReason(reason) {
  const MAP = {
    not_authenticated:   "Sign in to vote",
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
  return MAP[reason] || null;
}
