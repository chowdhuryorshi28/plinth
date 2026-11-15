"use client";
import React from "react";

/**
 * SkillScores component
 * Shows skill ratings in "full" (bars + scores + counts) or "compact" (top badges) variants.
 * Style: dark warm charcoal tokens, font-display, font-mono, native styling.
 */
export default function SkillScores({
  scores = [],
  variant = "full",
  className = "",
  emptyText = "No skill ratings yet",
}) {
  if (!scores || scores.length === 0) {
    if (variant === "full") {
      return (
        <div className={`text-[12px] text-inksoft italic ${className}`}>
          {emptyText}
        </div>
      );
    }
    return null;
  }

  if (variant === "compact") {
    const topThree = scores.slice(0, 3);
    return (
      <div className={`flex items-center gap-1.5 flex-wrap ${className}`}>
        {topThree.map((item) => {
          const scoreNum = Number(item.avg_score || item.score || 0);
          const countNum = Number(item.rating_count ?? item.ratings_count ?? item.count ?? 0);
          const scoreText = countNum > 0 ? scoreNum.toFixed(1) : "New";
          return (
            <span
              key={item.skill}
              className="inline-flex items-center gap-1.5 text-[11px] font-mono bg-paperdim border border-line px-2 py-0.5 rounded-[4px] text-ink"
              title={`${item.skill}: ${scoreText} (${countNum} project${countNum === 1 ? "" : "s"})`}
            >
              <span className="text-inksoft truncate max-w-[120px]">{item.skill}</span>
              <span className="font-bold text-accent">{scoreText}</span>
              {countNum > 0 && (
                <span className="text-[10px] text-inksoft/70">({countNum})</span>
              )}
            </span>
          );
        })}
      </div>
    );
  }

  // variant === "full"
  return (
    <div className={`space-y-2.5 ${className}`}>
      {scores.map((item) => {
        const scoreNum = Number(item.avg_score || item.score || 0);
        const countNum = Number(item.rating_count ?? item.ratings_count ?? item.count ?? 0);
        const pct = Math.max(0, Math.min(100, (scoreNum / 5) * 100));
        const scoreLabel = countNum > 0 ? scoreNum.toFixed(1) : "New";

        return (
          <div key={item.skill} className="space-y-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-ink truncate max-w-[200px]">
                {item.skill}
              </span>
              <div className="flex items-center gap-2 font-mono text-[11.5px]">
                <span className="font-bold text-ink">{scoreLabel}</span>
                <span className="text-inksoft">
                  ({countNum} project{countNum === 1 ? "" : "s"})
                </span>
              </div>
            </div>

            {/* Read-only slider-style progress bar */}
            <div className="h-1.5 w-full bg-paperdim rounded-full overflow-hidden border border-line/60">
              <div
                className="h-full bg-accent rounded-full transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
