"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import {
  Avatar,
  Pill,
  money,
  initials,
  PrimaryButton,
  IconPlus,
  IconStar,
  StatusBadge,
} from "../../components/ui";
import { budgetLabel, negotiableLabel } from "../../lib/format";
import SkillScores from "../../components/SkillScores";

function PinIcon() {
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
      className="shrink-0"
    >
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

export default function DashboardPage() {
  const supabase = createClient();
  const router = useRouter();
  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [myProjects, setMyProjects] = useState([]);
  const [portfolio, setPortfolio] = useState([]);
  const [myDeals, setMyDeals] = useState([]);
  const [skillScores, setSkillScores] = useState([]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user || null));
  }, []);

  useEffect(() => {
    if (user === null) router.push("/login");
    if (!user) return;
    supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single()
      .then(({ data }) => {
        if (data?.account_type === "pending_onboarding") {
          router.push("/onboarding");
          return;
        }
        setProfile(data);
      });
    supabase
      .from("projects")
      .select("*")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => setMyProjects(data || []));
    supabase
      .from("portfolio_items")
      .select("*")
      .eq("profile_id", user.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => setPortfolio(data || []));
    supabase
      .from("deals")
      .select("*, projects(title, id)")
      .eq("helper_id", user.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => setMyDeals(data || []));

    // Fetch skill scores for agent mode
    supabase
      .rpc("get_experts_skill_scores", { expert_ids: [user.id] })
      .then(({ data: scData, error: scErr }) => {
        if (!scErr && Array.isArray(scData)) setSkillScores(scData);
      })
      .catch(() => {});
  }, [user]);

  if (!user || !profile) {
    return (
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-10 animate-pulse space-y-8">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-paperdim"></div>
          <div className="space-y-2">
            <div className="h-5 w-48 bg-paperdim rounded"></div>
            <div className="h-3 w-24 bg-paperdim rounded"></div>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="border border-line rounded-[14px] p-6 h-28 bg-surface"
            ></div>
          ))}
        </div>
      </div>
    );
  }

  const isAgentMode = profile.current_mode === "agent";
  const rating = profile.rating_count
    ? (profile.rating_sum / profile.rating_count).toFixed(1)
    : "\u2014";

  return (
    <div className="max-w-6xl mx-auto px-5 md:px-8 py-10 space-y-8">
      {/* Header Row */}
      <div className="flex items-center justify-between flex-wrap gap-4 border border-line rounded-[14px] bg-surface p-6 md:p-8">
        <div className="flex items-center gap-4">
          <Avatar tag={initials(profile.display_name)} size={56} src={profile.avatar_url} />
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-display font-extrabold text-[24px] text-ink">
                {profile.display_name}
              </h1>
              <span
                className={`text-[11px] font-mono font-medium rounded-full px-2.5 py-0.5 border ${
                  isAgentMode
                    ? "border-[var(--amber,#D7A354)]/30 text-[var(--amber,#D7A354)] bg-[var(--amber,#D7A354)]/10"
                    : "border-accent/30 text-accent bg-accent/10"
                }`}
              >
                {isAgentMode ? "Agent view" : "Client view"}
              </span>
            </div>
            {profile.agent_code && (
              <p className="text-[12.5px] text-inksoft font-mono mt-1">{profile.agent_code}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/profile"
            className="px-4 py-2 rounded-[8px] border border-line text-[13px] font-medium text-ink bg-paperdim/50 hover:bg-paperdim transition-colors"
          >
            Edit profile
          </Link>
          {!isAgentMode && (
            <PrimaryButton onClick={() => router.push("/post")}>
              <IconPlus size={15} /> Post a Project
            </PrimaryButton>
          )}
        </div>
      </div>

      {isAgentMode ? (
        <>
          {/* AGENT MODE STATS */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div className="border border-line rounded-[14px] bg-surface p-5 md:p-6 space-y-1">
              <div className="text-[11.5px] uppercase tracking-wider text-inksoft font-medium">Rating</div>
              <div className="flex items-center gap-2 text-[26px] font-display font-bold text-ink">
                <IconStar size={20} className="text-[var(--amber,#D7A354)]" />
                <span>{rating}</span>
                {profile.rating_count > 0 && (
                  <span className="text-[12px] text-inksoft font-normal">
                    ({profile.rating_count} reviews)
                  </span>
                )}
              </div>
              {skillScores.length > 0 && (
                <div className="mt-3 pt-3 border-t border-line">
                  <SkillScores scores={skillScores} variant="compact" />
                </div>
              )}
            </div>

            <div className="border border-line rounded-[14px] bg-surface p-5 md:p-6 space-y-1">
              <div className="text-[11.5px] uppercase tracking-wider text-inksoft font-medium">Completed Projects</div>
              <div className="text-[26px] font-display font-bold text-ink">
                {profile.completed_count || 0}
              </div>
            </div>

            <div className="border border-line rounded-[14px] bg-surface p-5 md:p-6 space-y-1 col-span-2 md:col-span-1">
              <div className="text-[11.5px] uppercase tracking-wider text-inksoft font-medium">Active & Past Deals</div>
              <div className="text-[26px] font-display font-bold text-ink">
                {myDeals.length}
              </div>
            </div>
          </div>

          {/* DEALS SECTION */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-[18px] text-ink">My Deals</h2>
              <span className="text-[12.5px] text-inksoft">{myDeals.length} total</span>
            </div>

            {myDeals.length === 0 ? (
              <div className="border border-dashed border-line rounded-[14px] bg-surface/50 p-10 text-center text-inksoft">
                <p className="text-[14px]">No deals yet &mdash; offer to help on a project to get started.</p>
                <Link href="/" className="inline-block mt-3 text-accent text-[13px] hover:underline font-medium">
                  Browse open projects →
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {myDeals.map((d) => (
                  <Link
                    key={d.id}
                    href={`/projects/${d.projects?.id}`}
                    className="group card-lift border border-line rounded-[14px] bg-surface p-5 md:p-6 flex flex-col justify-between hover:border-accent/40 transition-all"
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        {d.status === "cancelled" ? (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-red-500 text-red-500 bg-red-500/10">
                            Cancelled
                          </span>
                        ) : d.status === "disputed" ? (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-[var(--amber,#D7A354)] text-[var(--amber,#D7A354)] bg-[var(--amber,#D7A354)]/10">
                            Under review
                          </span>
                        ) : d.status === "awaiting_payment" ? (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-[var(--amber,#D7A354)] text-[var(--amber,#D7A354)] bg-[var(--amber,#D7A354)]/10">
                            Awaiting payment
                          </span>
                        ) : (
                          <StatusBadge status={d.status === "completed" ? "completed" : "in_progress"} />
                        )}
                      </div>
                      <h3 className="font-display font-bold text-[15.5px] text-ink group-hover:text-accent transition-colors break-words mb-2">
                        {d.projects?.title || "Untitled Project"}
                      </h3>
                    </div>
                    <div className="mt-4 pt-3 border-t border-line flex items-center justify-between text-[13px]">
                      <span className="text-inksoft font-medium">Payout</span>
                      <span className="font-mono font-bold text-accent">{money(d.payout)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* PORTFOLIO SECTION */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-[18px] text-ink">My Portfolio</h2>
              <Link href="/profile#portfolio-section" className="text-accent text-[13px] hover:underline font-medium">
                Manage portfolio →
              </Link>
            </div>

            {portfolio.length === 0 ? (
              <div className="border border-dashed border-line rounded-[14px] bg-surface/50 p-10 text-center text-inksoft">
                <p className="text-[14px]">
                  No portfolio pieces yet.{" "}
                  <Link href="/profile#portfolio-section" className="text-accent underline font-medium">
                    Add projects on your profile
                  </Link>{" "}
                  to attract more clients.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {portfolio.map((item) => {
                  const imgUrl = item.image_path
                    ? supabase.storage.from("project-files").getPublicUrl(item.image_path).data.publicUrl
                    : null;
                  return (
                    <div
                      key={item.id}
                      className="card-lift border border-line rounded-[14px] bg-surface overflow-hidden group"
                    >
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={item.title}
                          className="w-full h-40 object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-40 bg-paperdim flex items-center justify-center text-inksoft text-[13px]">
                          No preview
                        </div>
                      )}
                      <div className="p-4">
                        <h3 className="font-display font-semibold text-[14.5px] text-ink truncate">
                          {item.title}
                        </h3>
                        {item.category && (
                          <p className="text-[12px] text-inksoft mt-0.5">{item.category}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {/* CLIENT MODE STATS */}
          <div className="grid grid-cols-2 gap-4">
            <div className="border border-line rounded-[14px] bg-surface p-5 md:p-6 space-y-1">
              <div className="text-[11.5px] uppercase tracking-wider text-inksoft font-medium">Projects Posted</div>
              <div className="text-[26px] font-display font-bold text-ink">{myProjects.length}</div>
            </div>
            <div className="border border-line rounded-[14px] bg-surface p-5 md:p-6 space-y-1">
              <div className="text-[11.5px] uppercase tracking-wider text-inksoft font-medium">Projects Completed</div>
              <div className="text-[26px] font-display font-bold text-ink">{profile.completed_count || 0}</div>
            </div>
          </div>

          {/* CLIENT PROJECTS */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-[18px] text-ink">My Posted Projects</h2>
              <span className="text-[12.5px] text-inksoft">{myProjects.length} total</span>
            </div>

            {myProjects.length === 0 ? (
              <div className="border border-dashed border-line rounded-[14px] bg-surface/50 p-10 text-center text-inksoft">
                <p className="text-[14px]">You haven&apos;t posted anything yet.</p>
                <div className="mt-4">
                  <PrimaryButton onClick={() => router.push("/post")}>
                    <IconPlus size={15} /> Post your first project
                  </PrimaryButton>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {myProjects.map((p) => {
                  const negotiable = negotiableLabel(p);
                  return (
                    <Link
                      key={p.id}
                      href={`/projects/${p.id}`}
                      className="group card-lift border border-line rounded-[14px] bg-surface p-5 flex flex-col justify-between hover:border-accent/40 transition-all"
                    >
                      <div>
                        <div className="flex items-center gap-2 mb-3">
                          <Pill>{p.category}</Pill>
                          {p.hidden ? (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-red-500 text-red-500 bg-red-500/10">
                              Hidden
                            </span>
                          ) : (
                            <StatusBadge status={p.status} />
                          )}
                        </div>
                        <h3 className="font-display font-bold text-[15.5px] text-ink group-hover:text-accent transition-colors break-words mb-2">
                          {p.title}
                        </h3>
                        {p.location && (
                          <div className="inline-flex items-center gap-1 text-[12px] text-inksoft mb-2">
                            <PinIcon />
                            <span>{p.location}</span>
                          </div>
                        )}
                      </div>
                      <div className="mt-4 pt-3 border-t border-line flex items-center justify-between">
                        <span className="text-[13.5px] font-mono font-semibold text-accent">
                          {budgetLabel(p)}
                        </span>
                        {negotiable && (
                          <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full border border-line text-inksoft bg-paperdim">
                            {negotiable}
                          </span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
