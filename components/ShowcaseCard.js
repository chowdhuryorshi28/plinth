"use client";
import Link from "next/link";
import { storageUrl } from "../lib/portfolio";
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
  const showVoteCount = (rank && rank <= 10) || isOwner;

  return (
    <div className="card-lift bg-surface border border-line rounded-[14px] overflow-hidden flex flex-col w-full h-[370px] shadow-sm hover:border-accent/40 transition-colors">
      {/* Thumbnail area */}
      <div
        onClick={() => onOpen?.(item)}
        className="relative aspect-[420/297] bg-paperdim shrink-0 cursor-pointer overflow-hidden group"
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={item.title}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-inksoft text-[12px]">
            No preview
          </div>
        )}

        {/* Top 10 Rank Badge */}
        {rank && rank <= 10 && (
          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-accent text-white font-mono text-[11px] font-bold shadow-md">
            #{rank}
          </span>
        )}

        {/* Hover overlay hint */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <span className="text-white text-[12.5px] font-medium bg-black/60 px-3 py-1.5 rounded-full backdrop-blur-sm">
            View portfolio
          </span>
        </div>
      </div>

      {/* Content area */}
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            {item.category ? (
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-accent font-semibold px-2 py-0.5 rounded-[4px] bg-accent/10 border border-accent/20 truncate">
                {item.category}
              </span>
            ) : <span />}

            {/* Exact vote count: shown ONLY for top 10 or piece owner */}
            {showVoteCount && (
              <span
                className="font-mono text-[11.5px] text-ink font-semibold shrink-0"
                title={`${voteCount || 0} weighted votes`}
              >
                {voteCount || 0} {(voteCount === 1 || voteCount === "1") ? "vote" : "votes"}
              </span>
            )}
          </div>

          <h3
            onClick={() => onOpen?.(item)}
            className="font-display font-bold text-[15px] text-ink line-clamp-1 cursor-pointer hover:text-accent transition-colors"
            title={item.title}
          >
            {item.title}
          </h3>
        </div>

        {/* Footer: Owner info & Vote button */}
        <div className="pt-3 border-t border-line flex items-center justify-between gap-2">
          <Link
            href={`/agents/${item.owner_id}`}
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-2 min-w-0 group/owner"
          >
            <Avatar tag={initials(item.owner_name)} size={24} />
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-[12.5px] text-ink font-medium truncate group-hover/owner:text-accent transition-colors">
                {item.owner_name}
              </span>
              {item.owner_verified && <VerifiedBadge size={13} showLabel={false} />}
            </div>
          </Link>

          <div onClick={(e) => e.stopPropagation()}>
            <VoteButton
              itemId={item.item_id || item.id}
              ownerId={item.owner_id}
              user={user}
              profile={profile}
              settings={settings}
              initialVoted={voted}
              onVoteChange={onVoteChange}
              size="sm"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
