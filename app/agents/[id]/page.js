"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import {
  Avatar,
  initials,
  IconStar,
  IconBriefcase,
  VerificationStatusBadge,
} from "../../../components/ui";
import ServiceCard from "../../../components/ServiceCard";
import { startOrOpenThread } from "../../../lib/chat";
import ReportButton from "../../../components/ReportButton";
import VerifiedBadge from "../../../components/VerifiedBadge";
import PortfolioViewer from "../../../components/PortfolioViewer";
import VoteButton from "../../../components/VoteButton";
import SkillScores from "../../../components/SkillScores";
import { getPages, storageUrl } from "../../../lib/portfolio";
import { EducationList } from "../../../components/EducationManager";
import { Icon, btnPrimary, btnGhost } from "../../../components/ProfileIcons";
import { checkIsAdmin } from "../../../lib/admin";

export default function AgentPublicProfilePage() {
  const { id } = useParams();
  const router = useRouter();
  const supabase = createClient();
  const [agent, setAgent] = useState(undefined);
  const [firm, setFirm] = useState(null);
  const [services, setServices] = useState([]);
  const [portfolio, setPortfolio] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [skillScores, setSkillScores] = useState([]);
  const [user, setUser] = useState(undefined);
  const [starting, setStarting] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [education, setEducation] = useState([]);
  const [showcaseBadge, setShowcaseBadge] = useState(null);
  const [currentUserProfile, setCurrentUserProfile] = useState(null);
  const [settings, setSettings] = useState(null);
  const [myVotes, setMyVotes] = useState({});
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminDeleting, setAdminDeleting] = useState(false);

  useEffect(() => {
    checkIsAdmin(supabase).then((ok) => setIsAdmin(ok));
    supabase.auth.getUser().then(({ data }) => {
      const u = data?.user || null;
      setUser(u);
      if (u) {
        supabase
          .from("profiles")
          .select("id, email_verified, created_at, suspended_at, display_name")
          .eq("id", u.id)
          .single()
          .then(({ data: p }) => setCurrentUserProfile(p || null));
      }
    });

    supabase.rpc("get_showcase_settings").then(({ data }) => {
      setSettings(data || null);
    });
  }, []);

  useEffect(() => {
    supabase.from("profiles").select("*").eq("id", id).single()
      .then(({ data }) => {
        setAgent(data || null);
        if (data) {
          supabase.from("firms").select("*").eq("profile_id", id).maybeSingle()
            .then(({ data: fData }) => setFirm(fData || null));
        }
      });
    supabase.from("portfolio_items").select("*").eq("profile_id", id)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        const items = data || [];
        setPortfolio(items);
        if (items.length > 0) {
          supabase
            .rpc("get_my_vote_status", { p_item_ids: items.map((x) => x.id) })
            .then(({ data: vData }) => {
              if (Array.isArray(vData)) {
                const map = {};
                vData.forEach((r) => {
                  map[r.item_id] = r.voted;
                });
                setMyVotes(map);
              }
            })
            .catch(() => {});
        }
      });
    supabase.from("profile_education").select("*").eq("profile_id", id)
      .order("end_year", { ascending: false, nullsFirst: true })
      .order("start_year", { ascending: false })
      .then(({ data }) => setEducation(data || []));
    supabase
      .from("ratings")
      .select("*, rater:profiles!ratings_rater_id_fkey(display_name, avatar_url)")
      .eq("ratee_id", id)
      .eq("hidden", false)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => setRatings(data || []));

    // Fetch skill scores for this expert
    supabase
      .rpc("get_experts_skill_scores", { expert_ids: [id] })
      .then(({ data, error }) => {
        if (!error && Array.isArray(data)) {
          setSkillScores(data);
        }
      })
      .catch(() => {});

    // Fetch active services offered by this profile
    supabase
      .from("gigs")
      .select("*")
      .eq("owner_id", id)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .then(({ data }) => setServices(data || []));

    // Fetch showcase winner badge
    supabase
      .rpc("get_winner_badge", { p_profile_id: id })
      .then(({ data, error }) => {
        if (!error && Array.isArray(data) && data.length > 0) {
          setShowcaseBadge(data[0]);
        }
      })
      .catch(() => {});
  }, [id]);

  async function messageAgent() {
    if (!user) { router.push("/login"); return; }
    if (user.id === id) return;
    setStarting(true);
    const threadId = await startOrOpenThread(supabase, {
      currentUserId: user.id,
      otherUserId: id,
      project: null,
    });
    setStarting(false);
    router.push(`/messages/${threadId}`);
  }

  async function messageForService(service) {
    if (!user) { router.push("/login"); return; }
    if (user.id === id) return;
    setStarting(true);
    const threadId = await startOrOpenThread(supabase, {
      currentUserId: user.id,
      otherUserId: id,
      project: null,
    });
    if (threadId) {
      await supabase.from("messages").insert({
        thread_id: threadId,
        sender_id: user.id,
        content: `Hi! I'm interested in your service: "${service.title}".`,
      });
    }
    setStarting(false);
    router.push(`/messages/${threadId}`);
  }

  async function handleAdminDeleteAccount() {
    if (!window.confirm(`Admin: Permanently delete account for "${displayName}" (${agent.email || agent.agent_code || "no email"})? This will delete all their projects, proposals, reviews, and authentication. Cannot be undone.`)) return;
    setAdminDeleting(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_delete_user", { p_user_id: id });
      if (rpcErr) {
        console.warn("admin_delete_user RPC fallback:", rpcErr);
        const { error: delErr } = await supabase.from("profiles").delete().eq("id", id);
        if (delErr) {
          if (delErr.message?.includes("permission denied") || rpcErr.message?.includes("function") || rpcErr.code === "PGRST202") {
            throw new Error("Database deletion procedure not installed yet. Please run the SQL script in your Supabase SQL Editor (see supabase/admin-delete-user.sql).");
          }
          throw delErr;
        }
      }
      window.alert("Account permanently deleted.");
      router.push("/admin/users");
    } catch (err) {
      window.alert("Failed to delete account: " + (err.message || "Unknown error"));
      setAdminDeleting(false);
    }
  }

  if (agent === undefined) return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Loading…</div>;
  if (agent === null) return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Agent not found.</div>;

  const rating = agent.rating_count ? (agent.rating_sum / agent.rating_count).toFixed(1) : null;
  const isSelf = user && user.id === id;
  const isFirm = !!firm || agent.account_type === "firm";
  const isFirmVerified = isFirm && (firm?.verification_status === "verified" || agent.verification_status === "verified");
  const isVerified = isFirmVerified || agent.verification_status === "verified";
  const avgRating = agent.rating_count ? agent.rating_sum / agent.rating_count : 0;
  const displayName = firm?.company_name || agent.display_name;

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8 space-y-6">
      {/* Back Button */}
      <button
        onClick={() => router.push("/agents")}
        className="inline-flex items-center gap-2 text-[13px] text-inksoft hover:text-ink transition-colors"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5" /><path d="m12 19-7-7 7-7" />
        </svg>
        Back to agents
      </button>

      {/* Admin Moderation Bar */}
      {isAdmin && !isSelf && (
        <div className="border border-red-500/30 bg-red-950/20 rounded-[12px] p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-bold text-red-400 uppercase tracking-wider flex items-center gap-1.5">
              <span>🛡️ Admin Moderation</span>
            </span>
            <span className="text-[12.5px] text-inksoft">
              Managing account for <strong className="text-ink">{displayName}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAdminDeleteAccount}
              disabled={adminDeleting}
              className="btn-press bg-red-600 hover:bg-red-700 text-white text-[12px] font-semibold px-3.5 py-1.5 rounded-[6px] transition-colors shadow-sm disabled:opacity-50"
            >
              {adminDeleting ? "Deleting…" : "Delete Account (Admin)"}
            </button>
          </div>
        </div>
      )}

      {/* ── Hero Card ── */}
      <section className="border border-line rounded-[14px] bg-surface p-6 md:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row gap-6">
          {/* Avatar */}
          <div className="relative shrink-0 self-start">
            <Avatar tag={initials(displayName)} size={92} src={agent.avatar_url} />
          </div>

          {/* Header info */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display font-extrabold text-[26px] sm:text-[28px] text-ink break-words">
                {displayName}
              </h1>
              {isFirm ? (
                isFirmVerified ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-emerald-500/30 text-emerald-500 bg-emerald-500/10">
                    <Icon name="check" size={12} /> Verified Firm
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border border-amber-500/30 text-amber-500 bg-amber-500/10">
                    Pending Verification
                  </span>
                )
              ) : (
                <>
                  <VerifiedBadge verified={agent.email_verified} />
                  {isVerified && (
                    <VerificationStatusBadge status="verified" />
                  )}
                </>
              )}
              {showcaseBadge && (
                <span
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-accent/40 text-accent bg-accent/10"
                  title={`Top 10 Winner · #${showcaseBadge.rank} in Showcase for ${showcaseBadge.month_key}: "${showcaseBadge.snapshot_title}"`}
                >
                  <span aria-hidden="true">🏆</span> Top 10 · {showcaseBadge.month_key}
                </span>
              )}
            </div>

            {isFirm ? (
              <p className="text-[13.5px] text-accent font-medium mt-1">
                {firm?.company_type || "Architecture Studio"}
                {firm?.district ? ` • ${firm.district}` : ""}
                {firm?.year_founded ? ` • Est. ${firm.year_founded}` : ""}
              </p>
            ) : (
              agent.specialty && (
                <p className="text-[13.5px] text-accent font-medium mt-1">{agent.specialty}</p>
              )
            )}
            {agent.agent_code && (
              <p className="text-[12px] text-inksoft font-mono mt-0.5">{agent.agent_code}</p>
            )}

            {/* Firm metadata details if available */}
            {isFirm && firm && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-paperdim/50 rounded-[8px] p-3.5 border border-line text-[12.5px] mt-4">
                {firm.company_email && (
                  <div>
                    <span className="text-[11px] uppercase tracking-wide text-inksoft block">Company Email</span>
                    <span className="text-ink font-mono">{firm.company_email}</span>
                  </div>
                )}
                {firm.website && (
                  <div>
                    <span className="text-[11px] uppercase tracking-wide text-inksoft block">Website</span>
                    <a href={firm.website} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline font-mono break-all">
                      {firm.website}
                    </a>
                  </div>
                )}
                {firm.contact_person_name && (
                  <div>
                    <span className="text-[11px] uppercase tracking-wide text-inksoft block">Contact Person</span>
                    <span className="text-ink font-medium">
                      {firm.contact_person_name} {firm.contact_person_role ? `(${firm.contact_person_role})` : ""}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Stats Row */}
            <div className="flex flex-wrap items-center gap-8 mt-5">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-paperdim/80 border border-line">
                  <div className="flex items-center gap-0.5">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <IconStar
                        key={i}
                        size={14}
                        className={i < Math.round(avgRating) ? "text-[var(--amber,#D7A354)]" : "text-line"}
                      />
                    ))}
                  </div>
                  <div className="flex items-baseline gap-1 text-[13px] ml-1">
                    <span className="font-display font-bold text-ink">
                      {rating || "5.0"}
                    </span>
                    <span className="text-[11px] text-inksoft">/ 5.0</span>
                  </div>
                </div>
                <div className="text-[12px] text-inksoft mt-1.5">
                  Rating ({agent.rating_count || 0} review{agent.rating_count !== 1 ? "s" : ""})
                </div>
              </div>
              <div>
                <div className="text-[20px] font-display font-bold text-ink">
                  {agent.completed_count || 0}
                </div>
                <div className="text-[12px] text-inksoft mt-1">Completed projects</div>
              </div>
            </div>

            {/* Skill Scores (Full Variant) directly below main rating */}
            {skillScores.length > 0 && (
              <div className="border-t border-line mt-6 pt-5 max-w-md">
                <h3 className="text-[11.5px] uppercase font-mono tracking-wider text-inksoft mb-3">
                  Skill Ratings
                </h3>
                <SkillScores scores={skillScores} variant="full" />
              </div>
            )}

            {/* Bio / Description */}
            {(firm?.description || agent.bio) && (
              <div className="border-t border-line mt-6 pt-5">
                <p className="text-[13.5px] text-inksoft leading-relaxed break-words">
                  {firm?.description || agent.bio}
                </p>
              </div>
            )}
          </div>

          {/* Message Button (right side, desktop) */}
          {!isSelf && (
            <div className="shrink-0 self-start hidden sm:block">
              <button
                type="button"
                onClick={messageAgent}
                disabled={starting}
                className={btnPrimary}
              >
                <Icon name="mail" size={15} />
                {starting ? "Starting…" : "Message"}
              </button>
            </div>
          )}
        </div>

        {/* Skills */}
        {agent.skills && agent.skills.length > 0 && (
          <div className="border-t border-line pt-5">
            <div className="text-[11px] uppercase tracking-wide text-inksoft font-medium mb-3">Skills & Software</div>
            <div className="flex flex-wrap gap-1.5">
              {agent.skills.map((s) => (
                <span key={s} className="text-[12px] font-medium text-ink bg-paperdim px-2.5 py-1 rounded-[6px] border border-line">
                  {s}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Mobile Message + Report */}
        <div className="border-t border-line pt-5 flex flex-wrap items-center gap-3">
          {!isSelf && (
            <button
              type="button"
              onClick={messageAgent}
              disabled={starting}
              className={btnPrimary + " sm:hidden"}
            >
              <Icon name="mail" size={15} />
              {starting ? "Starting…" : "Message"}
            </button>
          )}
          <ReportButton
            type="user"
            targetId={id}
            supabase={supabase}
            viewerId={user ? user.id : null}
            ownerId={id}
            label="Report this profile"
          />
        </div>
      </section>

      {/* ── Services Offered ── */}
      {(services.length > 0 || isSelf) && (
        <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-line flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[10px] border border-line bg-paperdim flex items-center justify-center text-accent shrink-0">
                <IconBriefcase size={15} />
              </div>
              <div>
                <h2 className="font-display font-bold text-[18px] text-ink">Gigs</h2>
                {services.length > 0 && (
                  <p className="text-[12.5px] text-inksoft">{services.length} gig{services.length !== 1 ? "s" : ""} offered</p>
                )}
              </div>
            </div>
            {isSelf && (
              <Link
                href="/services/new"
                className="text-[12.5px] font-medium px-3.5 py-1.5 rounded-[8px] border border-accent/40 text-accent bg-accent/10 hover:bg-accent/15 transition-colors"
              >
                + Post a Gig
              </Link>
            )}
          </div>

          {services.length === 0 ? (
            <div className="border border-dashed border-line rounded-[10px] py-10 text-center text-inksoft bg-paperdim/30">
              <p className="text-[13.5px]">Showcase what you&apos;re good at so clients can message you directly.</p>
              <Link href="/services/new" className="inline-block mt-2.5 text-accent text-[13px] underline">
                Post your first gig
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {services.map((svc) => (
                <ServiceCard
                  key={svc.id}
                  service={{ ...svc, owner: agent }}
                  onMessage={isSelf ? () => router.push(`/services/${svc.id}`) : messageForService}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── Portfolio ── */}
      <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7 space-y-5">
        <div className="flex items-center gap-2.5 pb-4 border-b border-line">
          <div className="w-8 h-8 rounded-[10px] border border-line bg-paperdim flex items-center justify-center text-accent shrink-0">
            <Icon name="image" size={15} />
          </div>
          <div>
            <h2 className="font-display font-bold text-[18px] text-ink">Portfolio</h2>
            {portfolio.length > 0 && (
              <p className="text-[12.5px] text-inksoft">{portfolio.length} piece{portfolio.length !== 1 ? "s" : ""}</p>
            )}
          </div>
        </div>

        {viewing && (
          <PortfolioViewer
            item={viewing}
            owner={{ id: id, name: agent.display_name, avatar: agent.avatar_url }}
            supabase={supabase}
            onClose={() => setViewing(null)}
            voteButton={
              <VoteButton
                itemId={viewing.id}
                ownerId={id}
                user={user}
                profile={currentUserProfile}
                settings={settings}
                initialVoted={myVotes[viewing.id] || false}
                onVoteChange={(v) => setMyVotes((prev) => ({ ...prev, [viewing.id]: v }))}
                size="sm"
                dark={true}
              />
            }
          />
        )}

        {portfolio.length === 0 ? (
          <div className="border border-dashed border-line rounded-[10px] py-12 text-center text-inksoft bg-paperdim/30">
            <Icon name="image" size={28} className="mx-auto text-inksoft/40 mb-3" />
            <p className="text-[13.5px]">No portfolio pieces added yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {portfolio.map((item) => {
              const pages = getPages(item);
              const cover = pages[0] ? storageUrl(supabase, pages[0].thumb) : "";
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setViewing(item)}
                  className="group text-left border border-line rounded-[10px] bg-paperdim/40 overflow-hidden hover:border-accent/50 transition-colors card-lift"
                >
                  <div className="relative aspect-[420/297] bg-paperdim">
                    {cover && (
                      <img src={cover} alt={item.title} loading="lazy" className="w-full h-full object-cover" />
                    )}
                    {pages.length > 1 && (
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[11px] font-mono">
                        {pages.length} pages
                      </span>
                    )}
                    <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/40 transition-colors text-white text-[13px] font-medium opacity-0 group-hover:opacity-100">
                      View portfolio
                    </span>
                  </div>
                  <div className="p-4 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display font-semibold text-[14.5px] text-ink break-words">{item.title}</h3>
                      {item.category && (
                        <p className="text-[12px] text-inksoft mt-1 truncate">{item.category}</p>
                      )}
                    </div>
                    <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                      <VoteButton
                        itemId={item.id}
                        ownerId={id}
                        user={user}
                        profile={currentUserProfile}
                        settings={settings}
                        initialVoted={myVotes[item.id] || false}
                        onVoteChange={(v) => setMyVotes((prev) => ({ ...prev, [item.id]: v }))}
                        variant="like"
                        showCount={true}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Education (Hidden for Firms) ── */}
      {!isFirm && education.length > 0 && (
        <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7 space-y-5">
          <div className="flex items-center gap-2.5 pb-4 border-b border-line">
            <div className="w-8 h-8 rounded-[10px] border border-line bg-paperdim flex items-center justify-center text-accent shrink-0">
              <Icon name="cap" size={15} />
            </div>
            <h2 className="font-display font-bold text-[18px] text-ink">Education</h2>
          </div>
          <EducationList items={education} />
        </section>
      )}

      {/* ── Reviews ── */}
      <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7 space-y-5">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-line flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] border border-line bg-paperdim flex items-center justify-center text-[var(--amber,#D7A354)] shrink-0">
              <IconStar size={15} className="text-[var(--amber,#D7A354)]" />
            </div>
            <div>
              <h2 className="font-display font-bold text-[18px] text-ink">Reviews</h2>
              {ratings.length > 0 && (
                <p className="text-[12.5px] text-inksoft">{ratings.length} review{ratings.length !== 1 ? "s" : ""}</p>
              )}
            </div>
          </div>
          {ratings.length > 0 && rating && (
            <div className="flex items-center gap-1.5 bg-paperdim border border-line rounded-[10px] px-4 py-2">
              <div className="flex gap-0.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <IconStar
                    key={i}
                    size={14}
                    className={i < Math.round(avgRating) ? "text-[var(--amber,#D7A354)]" : "text-line"}
                  />
                ))}
              </div>
              <span className="font-display font-bold text-[16px] text-ink ml-1">{rating}</span>
              <span className="text-[12px] text-inksoft">/ 5.0</span>
            </div>
          )}
        </div>

        {ratings.length === 0 ? (
          <div className="border border-dashed border-line rounded-[10px] py-10 text-center text-inksoft bg-paperdim/30">
            <IconStar size={28} className="mx-auto text-line mb-3" />
            <p className="text-[13.5px]">No reviews yet.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {ratings.map((r) => (
              <div key={r.id} className="border border-line rounded-[10px] bg-paperdim/40 p-5 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3">
                    <Avatar tag={initials(r.rater?.display_name || "?")} size={32} src={r.rater?.avatar_url} />
                    <div>
                      <div className="text-[13px] font-semibold text-ink">
                        {r.rater?.display_name || "Client"}
                      </div>
                      <div className="flex items-center gap-0.5 mt-0.5">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <IconStar key={i} size={12} className={i < r.stars ? "text-[var(--amber,#D7A354)]" : "text-line"} />
                        ))}
                        <span className="text-[11.5px] text-inksoft ml-1">{r.stars}/5</span>
                      </div>
                    </div>
                  </div>
                  {r.created_at && (
                    <span className="text-[11.5px] text-inksoft shrink-0">
                      {new Date(r.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  )}
                </div>

                {r.comment && (
                  <p className="text-[13.5px] text-ink leading-relaxed whitespace-pre-wrap break-words">
                    {r.comment}
                  </p>
                )}

                <ReportButton
                  type="review"
                  targetId={r.id}
                  supabase={supabase}
                  viewerId={user ? user.id : null}
                  ownerId={r.rater_id}
                  label="Report review"
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
