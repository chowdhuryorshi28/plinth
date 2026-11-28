"use client";
import Link from "next/link";
import { Avatar, initials, IconStar, money } from "./ui";

const DELIVERY_LABEL = (days) => {
  if (days === 1) return "1 day";
  if (days < 7) return `${days} days`;
  if (days === 7) return "1 week";
  if (days === 14) return "2 weeks";
  if (days === 21) return "3 weeks";
  if (days >= 30) return "1 month";
  return `${days} days`;
};

export default function ServiceCard({ service, onMessage }) {
  const owner = service.owner || {};
  const rating = owner.rating_count
    ? (owner.rating_sum / owner.rating_count).toFixed(1)
    : null;
  const coverImage = service.sample_images?.[0] || null;

  return (
    <div className="border border-line rounded-[14px] overflow-hidden bg-surface flex flex-col hover:border-accent/40 hover:shadow-md transition-all group">
      {/* Cover image */}
      <Link href={`/services/${service.id}`} className="block relative h-[160px] shrink-0 bg-paperdim border-b border-line overflow-hidden">
        {coverImage ? (
          <img
            src={coverImage}
            alt={service.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[#1E1E1E] text-inksoft">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
            </svg>
            <span className="font-mono text-[11px] uppercase tracking-wide px-2.5 py-1 rounded-[6px] bg-paperdim border border-line text-ink">
              {service.category}
            </span>
          </div>
        )}
        {/* Gig badge */}
        <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-black/85 backdrop-blur-md border border-white/20 text-white text-[11px] font-medium shadow-md pointer-events-none">
          Gig
        </span>
        {service.sample_images?.length > 1 && (
          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-[6px] bg-black/80 border border-white/20 text-white text-[11px] font-mono">
            1/{service.sample_images.length}
          </span>
        )}
      </Link>

      {/* Body */}
      <div className="p-4 flex flex-col flex-1 gap-3">
        {/* Category tag */}
        <span className="inline-flex self-start text-[10.5px] font-mono uppercase tracking-wider text-accent border border-accent/30 bg-accent/10 px-2 py-0.5 rounded-full">
          {service.category}
        </span>

        {/* Title */}
        <Link href={`/services/${service.id}`}>
          <h3 className="font-display font-semibold text-[14.5px] text-ink leading-snug hover:text-accent transition-colors line-clamp-2">
            {service.title}
          </h3>
        </Link>

        {/* Tags */}
        {service.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {service.tags.slice(0, 3).map((t) => (
              <span key={t} className="text-[10.5px] font-mono px-1.5 py-0.5 rounded-[4px] border border-line text-inksoft bg-paperdim">{t}</span>
            ))}
            {service.tags.length > 3 && (
              <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded-[4px] border border-line text-inksoft bg-paperdim">+{service.tags.length - 3}</span>
            )}
          </div>
        )}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Price + delivery */}
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10.5px] text-inksoft uppercase tracking-wide font-mono">Starting at</div>
            <div className="font-display font-bold text-[18px] text-ink">{money(service.starting_price)}</div>
          </div>
          <div className="text-right">
            <div className="text-[10.5px] text-inksoft uppercase tracking-wide font-mono">Delivery</div>
            <div className="text-[13px] text-ink font-medium">{DELIVERY_LABEL(service.delivery_days)}</div>
          </div>
        </div>

        {/* Divider */}
        <div className="border-t border-line" />

        {/* Owner + actions */}
        <div className="flex items-center justify-between gap-2">
          <Link href={`/agents/${owner.id}`} className="flex items-center gap-2 min-w-0 hover:opacity-80 transition-opacity">
            <Avatar tag={initials(owner.display_name)} src={owner.avatar_url} size={28} />
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-ink truncate">{owner.display_name || "Expert"}</div>
              {rating && (
                <div className="flex items-center gap-0.5">
                  <IconStar size={10} />
                  <span className="text-[10.5px] text-inksoft">{rating}</span>
                </div>
              )}
            </div>
          </Link>
          <button
            type="button"
            onClick={(e) => { e.preventDefault(); onMessage?.(service); }}
            className="shrink-0 text-[12px] font-medium px-3 py-1.5 rounded-[6px] border border-line text-inksoft hover:border-accent hover:text-accent transition-colors"
          >
            Message →
          </button>
        </div>
      </div>
    </div>
  );
}
