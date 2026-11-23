"use client";
import Link from "next/link";
import { storageUrl, isPdfItem } from "../lib/portfolio";
import { Avatar, VerifiedBadge, initials } from "./ui";
import VoteButton from "./VoteButton";

export default function ShowcaseCard({
  item,
  rank,
  voteCount,
  voted,
  user,
  profile,
  settings,
  supabase,
  onOpen,
  onVoteChange,
}) {
  const thumbUrl = item.thumb ? storageUrl(supabase, item.thumb) : "";
  const isOwner = user && user.id === item.owner_id;
  const isPdf = isPdfItem(item);

  // Rank badge styling
  const getRankBadge = () => {
    if (!rank || rank > 10) return null;
    const MedalIcon = () => (
      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="12" cy="8" r="7"/>
        <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>
      </svg>
    );

    if (rank === 1) {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-500 text-black font-mono text-[11px] font-extrabold shadow-md flex items-center gap-1.5">
          <MedalIcon /> #{rank}
        </span>
      );
    }
    if (rank === 2) {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-slate-200 via-gray-100 to-slate-300 text-black font-mono text-[11px] font-extrabold shadow-md flex items-center gap-1.5">
          <MedalIcon /> #{rank}
        </span>
      );
    }
    if (rank === 3) {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-600 to-amber-700 text-white font-mono text-[11px] font-extrabold shadow-md flex items-center gap-1.5">
          <MedalIcon /> #{rank}
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-black/65 text-white/95 font-mono text-[10.5px] font-bold border border-white/20 backdrop-blur-md shadow-sm">
        #{rank}
      </span>
    );
  };

  return (
    <div
      onClick={() => onOpen?.(item)}
      className="card-lift relative aspect-[16/10] w-full rounded-[16px] sm:rounded-[18px] overflow-hidden group border border-line/60 bg-paperdim hover:border-accent/60 shadow-sm hover:shadow-xl transition-all duration-300 cursor-pointer select-none"
    >
      {/* ── Portfolio Cover: Spans entire card in landscape view ── */}
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={item.title || "Portfolio showcase"}
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
        />
      ) : (
        <div className="absolute inset-0 w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-paperdim to-surface text-inksoft">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="opacity-40 mb-1.5">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
          <span className="text-[11.5px] font-medium tracking-wide">Portfolio preview</span>
        </div>
      )}

      {/* ── Dark Gradient Protection: PC appears on hover, Mobile always visible ── */}
      <div
        className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-black/15 pointer-events-none transition-opacity duration-300 opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        aria-hidden="true"
      />

      {/* ── Top Bar: Rank badge, Category, PDF tag, and Like Button ── */}
      <div className="absolute top-3 inset-x-3 sm:top-3.5 sm:inset-x-3.5 flex items-center justify-between gap-2 z-20 pointer-events-none">
        {/* Left: Badges */}
        <div className="flex items-center gap-1.5 min-w-0">
          {getRankBadge()}
          {item.category && (
            <span className="px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md text-white/90 border border-white/15 text-[10px] font-mono uppercase tracking-wider font-semibold truncate shadow-sm">
              {item.category}
            </span>
          )}
          {isPdf && (
            <span className="px-2 py-0.5 rounded-full bg-accent/90 backdrop-blur-md text-white border border-accent/40 text-[9.5px] font-mono uppercase font-bold tracking-wider shadow-sm flex items-center gap-1">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/>
                <polyline points="14 2 14 8 20 8"/>
              </svg>
              PDF
            </span>
          )}
        </div>

        {/* Right: Floating Like / Vote Button (Interactive) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto transition-transform duration-200"
        >
          <VoteButton
            itemId={item.item_id || item.id}
            ownerId={item.owner_id}
            user={user}
            profile={profile}
            settings={settings}
            initialVoted={voted}
            voteCount={voteCount}
            onVoteChange={onVoteChange}
            variant="like"
            showCount={true}
          />
        </div>
      </div>

      {/* ── Info Overlay (Upon cover): PC appears on hover, Mobile always shown ── */}
      <div
        className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 flex flex-col justify-end z-20 pointer-events-auto transition-all duration-300 ease-out opacity-100 translate-y-0 sm:opacity-0 sm:group-hover:opacity-100 sm:translate-y-2 sm:group-hover:translate-y-0"
      >
        {/* Project Title */}
        <h3
          className="font-display font-bold text-[15px] sm:text-[16px] text-white line-clamp-1 leading-snug drop-shadow-md mb-2 group-hover:text-amber-200 transition-colors"
          title={item.title}
        >
          {item.title}
        </h3>

        {/* Footer: Owner profile & View portfolio prompt */}
        <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2.5">
          <Link
            href={`/agents/${item.owner_id}`}
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-2 min-w-0 group/owner hover:opacity-90 transition-opacity"
          >
            <Avatar tag={initials(item.owner_name)} size={22} />
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-[12px] text-white/95 font-medium truncate group-hover/owner:text-accent transition-colors">
                {item.owner_name}
              </span>
              {item.owner_verified && <VerifiedBadge size={12} showLabel={false} />}
            </div>
          </Link>

          {/* View portfolio indicator */}
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-white/80 bg-white/10 hover:bg-white/20 backdrop-blur-sm px-2.5 py-0.5 rounded-full transition-colors shrink-0">
            <span>View</span>
            <span className="text-[9px]">→</span>
          </span>
        </div>
      </div>
    </div>
  );
}
