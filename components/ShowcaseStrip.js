"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "../lib/supabase/client";
import { storageUrl } from "../lib/portfolio";
import { Avatar, initials } from "./ui";

export default function ShowcaseStrip() {
  const supabase = createClient();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .rpc("get_showcase_top", {
        p_month: null,
        p_category: null,
        p_limit: 5,
        p_offset: 0,
      })
      .then(({ data, error }) => {
        if (!error && Array.isArray(data)) {
          // Only show if there are actual votes cast this month
          const active = data.filter((d) => Number(d.weighted_votes || 0) > 0);
          setItems(active);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading || items.length === 0) {
    return null; // Keep light: do not disturb layout if no votes yet
  }

  return (
    <section className="bg-surface border-b border-line py-6 overflow-hidden">
      <div className="max-w-[1400px] mx-auto px-5 md:px-8">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-accent animate-pulse" aria-hidden="true" />
            <h2 className="font-display font-bold text-[16px] text-ink">
              Top Showcase Portfolios This Month
            </h2>
          </div>
          <Link
            href="/showcase"
            className="text-[12.5px] font-medium text-accent hover:underline shrink-0"
          >
            View full Showcase &rarr;
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3.5">
          {items.map((item, index) => {
            const thumbUrl = item.thumb ? storageUrl(supabase, item.thumb) : "";
            const rank = Number(item.rank) || index + 1;

            return (
              <Link
                key={item.item_id || item.id}
                href="/showcase"
                className="group card-lift bg-paper border border-line rounded-[10px] overflow-hidden flex flex-col hover:border-accent/50 transition-all"
              >
                <div className="relative aspect-[420/297] bg-paperdim overflow-hidden">
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={item.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-inksoft text-[11px]">
                      No preview
                    </div>
                  )}
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-accent text-white font-mono text-[10px] font-bold shadow-md">
                    #{rank}
                  </span>
                </div>

                <div className="p-2.5 flex-1 flex flex-col justify-between">
                  <h3 className="font-display font-semibold text-[13px] text-ink line-clamp-1 group-hover:text-accent transition-colors">
                    {item.title}
                  </h3>
                  <div className="flex items-center gap-1.5 mt-2 pt-2 border-t border-line/60">
                    <Avatar tag={initials(item.owner_name)} size={18} />
                    <span className="text-[11.5px] text-inksoft truncate">
                      {item.owner_name}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
