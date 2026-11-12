"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import {
  Avatar,
  initials,
  IconSearch,
  IconStar,
  IconCheck,
  IconShieldCheck,
  SKILL_OPTIONS,
} from "../../components/ui";
import VerifiedBadge from "../../components/VerifiedBadge";

const FIRM_TYPES = [
  "Architecture studio",
  "Interior design studio",
  "Landscape studio",
  "Engineering consultancy",
  "Visualisation / 3D studio",
];

function PinIcon({ className = "shrink-0" }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function EntityCard({ item }) {
  const isFirm = item.isFirm;
  const rating = item.rating;

  return (
    <Link
      href={`/agents/${item.id}`}
      className="group card-lift text-left bg-surface border border-line rounded-[14px] p-5 flex flex-col justify-between h-full hover:border-accent/40 transition-all"
    >
      <div className="space-y-3.5">
        {/* Top Header: Avatar + Name + Badges */}
        <div className="flex items-start gap-3.5">
          <Avatar tag={initials(item.name)} size={48} src={item.avatar_url} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="font-display font-bold text-[16px] text-ink truncate group-hover:text-accent transition-colors">
                {item.name}
              </h3>
            </div>

            {/* Badges */}
            <div className="flex items-center gap-1.5 flex-wrap mt-1">
              {isFirm ? (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border border-emerald-500/30 text-emerald-500 bg-emerald-500/10">
                  <IconCheck size={11} /> Verified Firm
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center text-[10.5px] font-medium px-2 py-0.5 rounded-full border border-line text-inksoft bg-paperdim">
                    Architect
                  </span>
                  {item.email_verified && <VerifiedBadge verified={true} />}
                  {item.isVerified && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border border-emerald-500/30 text-emerald-500 bg-emerald-500/10">
                      <IconShieldCheck size={11} /> Verified
                    </span>
                  )}
                </>
              )}
            </div>

            {/* Specialty / Company Type */}
            {item.specialty && (
              <p className="text-[12.5px] text-accent font-medium truncate mt-1">
                {item.specialty}
              </p>
            )}
          </div>
        </div>

        {/* Location pin if available */}
        {item.district && (
          <div className="inline-flex items-center gap-1 text-[12px] text-inksoft">
            <PinIcon />
            <span>{item.district}</span>
          </div>
        )}

        {/* Bio / Description snippet */}
        {item.bio && (
          <p className="text-[13px] text-inksoft leading-relaxed line-clamp-2">
            {item.bio}
          </p>
        )}

        {/* Tags / Skills */}
        {item.skills && item.skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {item.skills.slice(0, 4).map((s) => (
              <span
                key={s}
                className="text-[11px] font-medium text-inksoft bg-paperdim px-2 py-0.5 rounded-[6px] border border-line"
              >
                {s}
              </span>
            ))}
            {item.skills.length > 4 && (
              <span className="text-[11px] text-inksoft bg-paperdim px-1.5 py-0.5 rounded-[6px] border border-line">
                +{item.skills.length - 4}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer: Rating + Completed Projects */}
      <div className="mt-4 pt-3 border-t border-line flex items-center justify-between text-[12.5px]">
        <div className="flex items-center gap-1.5 font-semibold text-ink">
          <IconStar size={14} className="text-[var(--amber,#D7A354)]" />
          <span>{rating || "New"}</span>
          {item.rating_count > 0 && (
            <span className="text-[11px] text-inksoft font-normal">
              ({item.rating_count})
            </span>
          )}
        </div>
        <div className="text-[12px] text-inksoft font-mono">
          {isFirm && item.year_founded
            ? `Est. ${item.year_founded}`
            : `${item.completed_count || 0} completed`}
        </div>
      </div>
    </Link>
  );
}

export default function AgentsDirectoryPage() {
  const supabase = createClient();
  const [entities, setEntities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [entityType, setEntityType] = useState("all"); // "all" | "agent" | "firm"
  const [category, setCategory] = useState("All");

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      try {
        // Fetch profiles
        const { data: profilesData } = await supabase
          .from("profiles")
          .select("*")
          .eq("search_ready", true)
          .order("rating_sum", { ascending: false })
          .limit(60);

        // Fetch verified firms
        const { data: firmsData } = await supabase
          .from("firms")
          .select("*, profiles:profile_id(*)")
          .order("created_at", { ascending: false })
          .limit(40);

        const list = [];
        const seenProfileIds = new Set();

        // 1. Process firms
        (firmsData || []).forEach((f) => {
          seenProfileIds.add(f.profile_id);
          const p = f.profiles || {};
          list.push({
            id: f.profile_id,
            name: f.company_name,
            avatar_url: p.avatar_url || null,
            isFirm: true,
            isVerified: f.verification_status === "verified",
            specialty: f.company_type || "Architecture Studio",
            district: f.district || p.district || "",
            bio: f.description || p.bio || "",
            year_founded: f.year_founded,
            skills: [f.company_type, f.district].filter(Boolean),
            rating: p.rating_count ? (p.rating_sum / p.rating_count).toFixed(1) : null,
            rating_count: p.rating_count || 0,
            completed_count: p.completed_count || 0,
            email_verified: p.email_verified || false,
            website: f.website || "",
          });
        });

        // 2. Process independent agents (excluding already processed firms)
        (profilesData || []).forEach((p) => {
          if (p.account_type === "firm" && seenProfileIds.has(p.id)) {
            return;
          }
          if (seenProfileIds.has(p.id)) return;

          const isFirmAccount = p.account_type === "firm";
          list.push({
            id: p.id,
            name: p.display_name,
            avatar_url: p.avatar_url,
            isFirm: isFirmAccount,
            isVerified: p.verification_status === "verified",
            specialty: p.specialty || (isFirmAccount ? "Architecture Studio" : "Architectural Specialist"),
            district: p.district || "",
            bio: p.bio || "",
            skills: p.skills || [],
            rating: p.rating_count ? (p.rating_sum / p.rating_count).toFixed(1) : null,
            rating_count: p.rating_count || 0,
            completed_count: p.completed_count || 0,
            email_verified: p.email_verified || false,
          });
        });

        setEntities(list);
      } catch (err) {
        console.error("Error loading directory:", err);
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  // Filter options based on selected entity type
  const categoryOptions = useMemo(() => {
    if (entityType === "firm") {
      return ["All", ...FIRM_TYPES];
    }
    return ["All", ...SKILL_OPTIONS];
  }, [entityType]);

  // Reset category filter when entity type changes
  const handleEntityTypeChange = (type) => {
    setEntityType(type);
    setCategory("All");
  };

  // Counts for tabs
  const counts = useMemo(() => {
    const total = entities.length;
    const firms = entities.filter((e) => e.isFirm).length;
    const agents = entities.filter((e) => !e.isFirm).length;
    return { total, firms, agents };
  }, [entities]);

  // Filtered entity list
  const filtered = useMemo(() => {
    return entities.filter((item) => {
      // 1. Entity type check
      if (entityType === "agent" && item.isFirm) return false;
      if (entityType === "firm" && !item.isFirm) return false;

      // 2. Subcategory / skill filter
      if (category !== "All") {
        if (item.isFirm) {
          const matchSpecialty = (item.specialty || "").toLowerCase().includes(category.toLowerCase());
          const matchSkills = (item.skills || []).some((s) => s.toLowerCase().includes(category.toLowerCase()));
          if (!matchSpecialty && !matchSkills) return false;
        } else {
          if (!(item.skills || []).includes(category)) return false;
        }
      }

      // 3. Search query
      const q = query.trim().toLowerCase();
      if (q) {
        const nameMatch = (item.name || "").toLowerCase().includes(q);
        const specMatch = (item.specialty || "").toLowerCase().includes(q);
        const distMatch = (item.district || "").toLowerCase().includes(q);
        const bioMatch = (item.bio || "").toLowerCase().includes(q);
        const skillMatch = (item.skills || []).some((s) => s.toLowerCase().includes(q));
        if (!nameMatch && !specMatch && !distMatch && !bioMatch && !skillMatch) {
          return false;
        }
      }

      return true;
    });
  }, [entities, entityType, category, query]);

  return (
    <div className="max-w-[1400px] mx-auto px-5 md:px-8 py-10 space-y-8">
      {/* Hero Header */}
      <div>
        <h1 className="font-display font-extrabold text-[28px] md:text-[32px] text-ink tracking-tight">
          Find Talent & Studios
        </h1>
        <p className="text-[14px] md:text-[15px] text-inksoft mt-1.5 max-w-2xl leading-relaxed">
          Discover verified architects, 3D visualization specialists, and registered design firms for your architecture and design projects.
        </p>
      </div>

      {/* Main Filter Section */}
      <div className="space-y-4">
        {/* Row 1: Primary Entity Switcher (All / Agents / Firms) + Search Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Entity Type Toggle Pills */}
          <div className="inline-flex items-center p-1 rounded-[10px] bg-paperdim border border-line self-start">
            <button
              type="button"
              onClick={() => handleEntityTypeChange("all")}
              className={`px-3.5 py-1.5 rounded-[8px] text-[13px] font-medium transition-all ${
                entityType === "all"
                  ? "bg-surface text-ink shadow-sm font-semibold"
                  : "text-inksoft hover:text-ink"
              }`}
            >
              All Directory
              <span className="ml-1.5 text-[11px] text-inksoft font-mono">
                ({counts.total})
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleEntityTypeChange("agent")}
              className={`px-3.5 py-1.5 rounded-[8px] text-[13px] font-medium transition-all ${
                entityType === "agent"
                  ? "bg-surface text-ink shadow-sm font-semibold"
                  : "text-inksoft hover:text-ink"
              }`}
            >
              Architects & Agents
              <span className="ml-1.5 text-[11px] text-inksoft font-mono">
                ({counts.agents})
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleEntityTypeChange("firm")}
              className={`px-3.5 py-1.5 rounded-[8px] text-[13px] font-medium transition-all ${
                entityType === "firm"
                  ? "bg-surface text-ink shadow-sm font-semibold"
                  : "text-inksoft hover:text-ink"
              }`}
            >
              Firms & Studios
              <span className="ml-1.5 text-[11px] text-inksoft font-mono">
                ({counts.firms})
              </span>
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative w-full md:w-80">
            <IconSearch
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-inksoft pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                entityType === "firm"
                  ? "Search studios, city, type…"
                  : entityType === "agent"
                  ? "Search agents, software, specialty…"
                  : "Search architects, firms, skills…"
              }
              className="w-full h-10 pl-9 pr-8 rounded-[8px] border border-line text-ink text-[13.5px] bg-surface placeholder:text-inksoft/70 focus:outline-none focus:border-accent transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-inksoft hover:text-ink text-[12px] p-1"
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Subcategory Pills (Skills or Firm Types) */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none items-center">
          <span className="text-[12px] text-inksoft font-medium uppercase tracking-wider shrink-0 mr-1 hidden sm:inline">
            {entityType === "firm" ? "Category:" : "Skill:"}
          </span>
          {categoryOptions.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setCategory(opt)}
              className={`shrink-0 text-[12.5px] font-medium px-3 py-1 rounded-[8px] border transition-all ${
                category === opt
                  ? "bg-ink text-paper border-ink shadow-sm"
                  : "border-line text-inksoft hover:text-ink bg-surface hover:border-ink/40"
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      {/* Directory Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div
              key={i}
              className="border border-line rounded-[14px] bg-surface p-5 h-56 animate-pulse space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-full bg-paperdim shrink-0"></div>
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-3/4 bg-paperdim rounded"></div>
                  <div className="h-3 w-1/2 bg-paperdim rounded"></div>
                </div>
              </div>
              <div className="h-3 w-full bg-paperdim rounded"></div>
              <div className="h-3 w-5/6 bg-paperdim rounded"></div>
              <div className="h-8 w-full bg-paperdim/60 rounded mt-auto"></div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="border border-dashed border-line rounded-[14px] bg-surface/50 py-20 text-center text-inksoft space-y-3">
          <p className="font-display font-medium text-[16px] text-ink">
            No {entityType === "firm" ? "firms" : entityType === "agent" ? "agents" : "profiles"} found
          </p>
          <p className="text-[13.5px] max-w-sm mx-auto">
            Try adjusting your search keywords or switching filters to view more profiles.
          </p>
          {(query || category !== "All" || entityType !== "all") && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setCategory("All");
                setEntityType("all");
              }}
              className="text-[13px] text-accent hover:underline font-medium inline-block pt-1"
            >
              Reset all filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {filtered.map((item) => (
            <EntityCard key={`${item.isFirm ? "firm" : "agent"}-${item.id}`} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
