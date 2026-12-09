"use client";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../../lib/supabase/client";
import { Avatar, Pill, initials, StatusBadge, IconShieldCheck, IconStar, money } from "../../../components/ui";
import { startOrOpenThread } from "../../../lib/chat";
import { budgetLabel, negotiableLabel } from "../../../lib/format";
import ReportButton from "../../../components/ReportButton";
import VerifiedBadge from "../../../components/VerifiedBadge";
import SkillScores from "../../../components/SkillScores";
import { notifyAdmins } from "../../../lib/notifications";
import { checkIsAdmin } from "../../../lib/admin";

// Clean UI icons matching the Profile page conventions
function Icon({ name, size = 16, className = "" }) {
  const paths = {
    arrowLeft: (
      <>
        <path d="M19 12H5" />
        <path d="m12 19-7-7 7-7" />
      </>
    ),
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </>
    ),
    pin: (
      <>
        <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
        <circle cx="12" cy="10" r="3" />
      </>
    ),
    hourglass: (
      <>
        <path d="M5 22h14" />
        <path d="M5 2h14" />
        <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" />
        <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />
      </>
    ),
    wallet: (
      <>
        <rect width="20" height="14" x="2" y="5" rx="2" />
        <line x1="2" x2="22" y1="10" y2="10" />
      </>
    ),
    bulb: (
      <>
        <path d="M9 18h6" />
        <path d="M10 21h4" />
        <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
      </>
    ),
    doc: (
      <>
        <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" x2="8" y1="13" y2="13" />
        <line x1="16" x2="8" y1="17" y2="17" />
        <line x1="10" x2="8" y1="9" y2="9" />
      </>
    ),
    send: (
      <>
        <path d="m22 2-7 20-4-9-9-4Z" />
        <path d="M22 2 11 13" />
      </>
    ),
    flag: (
      <>
        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
        <line x1="4" x2="4" y1="22" y2="15" />
      </>
    ),
    expand: (
      <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
    ),
    image: (
      <>
        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      </>
    ),
    x: (
      <>
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </>
    ),
    tag: (
      <>
        <path d="M3 12V4h8l10 10-8 8L3 12z" />
        <circle cx="7.5" cy="8.5" r="1.2" />
      </>
    ),
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

// Consistent button styles from profile page
const btnPrimary =
  "btn-press inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[10px] bg-ink text-paper text-[13.5px] font-medium hover:bg-accent hover:text-paper transition-colors disabled:opacity-40";
const btnGhost =
  "btn-press inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[10px] border border-line text-ink text-[13.5px] font-medium bg-transparent hover:border-ink transition-colors disabled:opacity-40";
const btnText =
  "inline-flex items-center gap-1.5 text-[13px] text-ink hover:text-accent transition-colors disabled:opacity-40";

export default function ProjectDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const supabase = createClient();
  const [p, setP] = useState(undefined);
  const [files, setFiles] = useState([]);
  const [viewerId, setViewerId] = useState(undefined);
  const [interestedAgents, setInterestedAgents] = useState([]);
  const [totalOfferCount, setTotalOfferCount] = useState(0);
  const [activeOffer, setActiveOffer] = useState(null);
  const [pinnedOfferId, setPinnedOfferId] = useState(null);
  const hoverTimeoutRef = useRef(null);

  const handleHoverOffer = (offer) => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    if (offer) {
      setActiveOffer(offer);
    } else {
      // 800ms grace period so user can move mouse across to left column
      hoverTimeoutRef.current = setTimeout(() => {
        if (!pinnedOfferId) {
          setActiveOffer(null);
        }
      }, 800);
    }
  };

  const handleSelectOffer = (offer) => {
    if (pinnedOfferId === offer.id) {
      setPinnedOfferId(null);
      setActiveOffer(null);
    } else {
      setPinnedOfferId(offer.id);
      setActiveOffer(offer);
    }
  };

  const handleClosePreview = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    setPinnedOfferId(null);
    setActiveOffer(null);
  };

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setViewerId(data?.user?.id || null));
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadProject() {
      // Step 1: Try full profile query first
      let { data, error } = await supabase
        .from("projects")
        .select(`
          *,
          profiles!projects_owner_id_fkey(
            id,
            display_name,
            agent_code,
            avatar_url,
            bio,
            specialty,
            skills,
            rating_sum,
            rating_count,
            completed_count,
            account_type,
            verification_status
          )
        `)
        .eq("id", id)
        .single();

      // Step 2: If error (e.g. schema cache / column missing), fall back to minimal query
      if (error || !data) {
        const fallback = await supabase
          .from("projects")
          .select("*, profiles!projects_owner_id_fkey(id, display_name, agent_code, avatar_url)")
          .eq("id", id)
          .single();
        data = fallback.data || null;
      }

      if (cancelled || !data) {
        if (!cancelled) setP(data || null);
        return;
      }

      // Step 3: Load firm record for the project owner
      let firmData = null;
      if (data.owner_id) {
        const { data: f } = await supabase
          .from("firms")
          .select("profile_id, company_name, company_type, district, website, company_email, contact_person_name, contact_person_role, year_founded, description, verification_status")
          .eq("profile_id", data.owner_id)
          .maybeSingle();
        firmData = f || null;
      }

      if (!cancelled) {
        setP({ ...data, owner_firm: firmData });
      }
    }

    loadProject();

    const channel = supabase
      .channel(`project-detail-${id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "projects", filter: `id=eq.${id}` },
        () => {
          if (!cancelled) loadProject();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "offers", filter: `project_id=eq.${id}` },
        () => {
          if (!cancelled) fetchInterestedAgents();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [id]);

  useEffect(() => {
    supabase
      .from("project_files")
      .select("*")
      .eq("project_id", id)
      .order("created_at", { ascending: true })
      .then(({ data }) => setFiles(data || []));
  }, [id]);

  // Load real interested agents from offers table
  const fetchInterestedAgents = async () => {
    // 1. Try public RPC if available
    try {
      const { data: rpcData } = await supabase.rpc("get_project_interested_agents", { p_project_id: id });
      if (rpcData && rpcData.length > 0) {
        setInterestedAgents(rpcData);
        setTotalOfferCount(rpcData.length);
        return;
      }
    } catch {
      // fallback
    }

    // 2. Direct query from offers (works when RLS allows or for project owner)
    const { data } = await supabase
      .from("offers")
      .select("id, agent_id, created_at, profiles(display_name, avatar_url)")
      .eq("project_id", id)
      .order("created_at", { ascending: false });

    if (data) {
      // Deduplicate unique agents
      const seen = new Set();
      const unique = [];
      data.forEach((item) => {
        if (item.profiles && !seen.has(item.agent_id)) {
          seen.add(item.agent_id);
          unique.push({
            agent_id: item.agent_id,
            display_name: item.profiles.display_name,
            avatar_url: item.profiles.avatar_url,
          });
        }
      });
      setInterestedAgents(unique);
      setTotalOfferCount(unique.length);
    }
  };

  useEffect(() => {
    if (id) fetchInterestedAgents();
  }, [id]);

  if (p === undefined) return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Loading…</div>;
  if (p === null) return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Project not found.</div>;
  if (viewerId === undefined) return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Loading&hellip;</div>;
  if (p.hidden && viewerId !== p.owner_id) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">This project is not available.</div>;
  }

  const ownerFirm = p.owner_firm;
  const isFirm = p.profiles?.account_type === "firm" || !!ownerFirm;
  const isFirmVerified = isFirm && (ownerFirm?.verification_status === "verified" || p.profiles?.verification_status === "verified");
  const isOwnerVerified = p.profiles?.verification_status === "verified" || isFirmVerified;
  const ownerName = (isFirm && ownerFirm?.company_name) || p.profiles?.display_name || "Kashem";
  const ownerRating = p.profiles?.rating_count ? (p.profiles.rating_sum / p.profiles.rating_count).toFixed(1) : null;
  const imageFiles = files.filter((f) => f.file_type?.startsWith("image/"));
  const otherFiles = files.filter((f) => !f.file_type?.startsWith("image/"));
  const negotiable = negotiableLabel(p);

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8 space-y-6">
      {p.hidden && p.status !== "direct" && (
        <div className="border border-red-500 rounded-[14px] bg-red-950/20 px-5 py-4 text-[13.5px] text-ink">
          {p.hidden_kind === "suspension"
            ? "This project is hidden from other people while your account is suspended."
            : "This project was removed from public view by Plinth" + (p.hidden_reason ? ": " + p.hidden_reason : ".")}
        </div>
      )}
      {p.status === "direct" && (
        <div className="border border-accent/30 rounded-[14px] bg-accent/10 px-5 py-4 text-[13.5px] text-ink flex items-center justify-between gap-4">
          <div>
            <div className="font-semibold text-accent">Direct In-Chat Project</div>
            <div className="text-[12px] text-inksoft mt-0.5">This project is controlled directly inside your chat conversation.</div>
          </div>
          <button
            type="button"
            onClick={() => router.push("/messages")}
            className="btn-press shrink-0 px-3.5 py-1.5 rounded-[8px] bg-accent text-white font-medium text-[12px]"
          >
            Go to Messages
          </button>
        </div>
      )}

      {/* Back button */}
      <div>
        <button onClick={() => router.push("/")} className={btnText}>
          <Icon name="arrowLeft" size={15} /> Back to projects
        </button>
      </div>

      {/* Top Header Card following profile page header pattern */}
      <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
          <Pill tone="accent">
            <Icon name="tag" size={12} /> {p.category || "Design"}
          </Pill>
          <StatusBadge status={p.status} />
        </div>

        <h1 className="font-display font-extrabold text-[28px] md:text-[32px] text-ink leading-tight break-words">
          {p.title}
        </h1>

        <div className="flex items-center gap-3 mt-4 flex-wrap">
          <Avatar tag={initials(ownerName)} size={38} src={p.profiles?.avatar_url} />
          <div>
            <div className="text-[13.5px] text-ink font-medium">Posted by {ownerName}</div>
            <div className="text-[12px] text-inksoft font-mono">
              {new Date(p.created_at).toLocaleString()}
            </div>
          </div>
        </div>
      </section>

      {/* Main Layout Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Column: Gallery & Details */}
        <div className="lg:col-span-2 space-y-6 min-w-0">
          {imageFiles.length > 0 && (
            <ProjectGallery images={imageFiles} title={p.title} supabase={supabase} />
          )}

          {/* Project description */}
          <section className="border border-line rounded-[14px] bg-surface p-6">
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0">
                <Icon name="doc" size={15} />
              </div>
              <h2 className="font-display font-bold text-[16px] text-ink">Project description</h2>
            </div>
            <p className="text-[14px] text-inksoft leading-relaxed break-words whitespace-pre-wrap">
              {p.description}
            </p>
          </section>

          {/* Requirements */}
          {p.requirements?.length > 0 && (
            <section className="border border-line rounded-[14px] bg-surface p-6">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0">
                  <Icon name="check" size={15} />
                </div>
                <h2 className="font-display font-bold text-[16px] text-ink">Requirements</h2>
              </div>
              <ul className="space-y-2.5">
                {p.requirements.map((r, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[14px] text-ink">
                    <span className="w-5 h-5 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0 mt-0.5">
                      <Icon name="check" size={11} />
                    </span>
                    <span className="leading-snug">{r}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Profile Details of the Person / Firm who posted the project (Below Requirements) */}
          <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7 space-y-5">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-line flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0">
                  <Icon name="tag" size={15} />
                </div>
                <div>
                  <h2 className="font-display font-bold text-[16px] text-ink">
                    {isFirm ? "About the Firm" : "About the Project Poster"}
                  </h2>
                  <p className="text-[12.5px] text-inksoft">
                    {isFirm
                      ? "Company profile of the firm that posted this project"
                      : "Profile details of the architect / employer who posted this project"}
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                  isFirm
                    ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/25"
                    : "bg-paperdim text-inksoft border-line"
                }`}
              >
                {isFirm ? "Firm Account" : p.profiles?.account_type === "client" ? "Client Account" : "Architect"}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-5 items-start">
              <Avatar tag={initials(ownerName)} size={68} src={p.profiles?.avatar_url} />

              <div className="flex-1 min-w-0 space-y-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display font-extrabold text-[19px] sm:text-[21px] text-ink break-words">
                      {ownerName}
                    </h3>
                    {isFirmVerified ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border border-emerald-500 text-emerald-500 bg-emerald-500/10">
                        <Icon name="check" size={11} /> Verified Firm
                      </span>
                    ) : isOwnerVerified ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border border-emerald-500 text-emerald-500 bg-emerald-500/10">
                        <IconShieldCheck size={12} className="text-emerald-500 shrink-0" /> Verified
                      </span>
                    ) : null}
                  </div>

                  {isFirm && (ownerFirm?.company_type || ownerFirm?.district) ? (
                    <p className="text-[13px] text-accent font-medium mt-1">
                      {ownerFirm.company_type || "Architecture Studio"}
                      {ownerFirm.district ? ` • ${ownerFirm.district}` : ""}
                      {ownerFirm.year_founded ? ` • Est. ${ownerFirm.year_founded}` : ""}
                    </p>
                  ) : p.profiles?.specialty ? (
                    <p className="text-[13px] text-accent font-medium mt-1">
                      {p.profiles.specialty}
                    </p>
                  ) : p.profiles?.agent_code ? (
                    <p className="text-[12px] font-mono text-inksoft mt-1">
                      {p.profiles.agent_code}
                    </p>
                  ) : null}
                </div>

                {(ownerFirm?.description || p.profiles?.bio) && (
                  <p className="text-[13.5px] text-inksoft leading-relaxed whitespace-pre-wrap break-words">
                    {ownerFirm?.description || p.profiles?.bio}
                  </p>
                )}

                {/* Skills tags for architects */}
                {!isFirm && p.profiles?.skills && p.profiles.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {p.profiles.skills.map((s) => (
                      <span
                        key={s}
                        className="text-[11px] font-medium px-2 py-0.5 rounded-[4px] bg-paperdim text-inksoft border border-line"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                )}

                {/* Metadata & Key Info Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-3 border-t border-line text-[12.5px]">
                  {isFirm && ownerFirm?.contact_person_name && (
                    <div className="flex flex-col">
                      <span className="text-[10.5px] uppercase tracking-wide text-inksoft font-medium">Contact Person</span>
                      <span className="text-ink font-medium mt-0.5 truncate">
                        {ownerFirm.contact_person_name}
                        {ownerFirm.contact_person_role ? ` (${ownerFirm.contact_person_role})` : ""}
                      </span>
                    </div>
                  )}

                  {isFirm && ownerFirm?.website && (
                    <div className="flex flex-col min-w-0">
                      <span className="text-[10.5px] uppercase tracking-wide text-inksoft font-medium">Website</span>
                      <a
                        href={ownerFirm.website.startsWith("http") ? ownerFirm.website : `https://${ownerFirm.website}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent font-medium mt-0.5 truncate hover:underline"
                      >
                        {ownerFirm.website.replace(/^https?:\/\//, "")}
                      </a>
                    </div>
                  )}

                  <div className="flex flex-col">
                    <span className="text-[10.5px] uppercase tracking-wide text-inksoft font-medium">Rating</span>
                    <span className="inline-flex items-center gap-1 text-ink font-semibold mt-0.5">
                      <IconStar size={12} className="text-[var(--amber,#D7A354)] shrink-0" />
                      {ownerRating ? `${ownerRating} / 5.0` : "New (No reviews yet)"}
                    </span>
                  </div>

                  <div className="flex flex-col">
                    <span className="text-[10.5px] uppercase tracking-wide text-inksoft font-medium">Completed Projects</span>
                    <span className="text-ink font-semibold mt-0.5">
                      {p.profiles?.completed_count || 0}
                    </span>
                  </div>

                  {!isFirm && p.profiles?.id && p.profiles?.account_type !== "client" && (
                    <div className="flex flex-col justify-end">
                      <Link
                        href={`/agents/${p.profiles.id}`}
                        className="text-accent font-medium hover:underline inline-flex items-center gap-1 text-[12.5px]"
                      >
                        View full agent profile &rarr;
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Project files */}
          {otherFiles.length > 0 && (
            <section className="border border-line rounded-[14px] bg-surface p-6">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0">
                  <Icon name="doc" size={15} />
                </div>
                <h2 className="font-display font-bold text-[16px] text-ink">Project files</h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {otherFiles.map((f) => {
                  const { data } = supabase.storage.from("project-files").getPublicUrl(f.file_path);
                  return (
                    <a
                      key={f.id}
                      href={data.publicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="border border-line rounded-[10px] bg-paperdim hover:border-accent p-4 flex flex-col items-center justify-center text-center transition-colors group"
                    >
                      <span className="w-8 h-8 rounded-full bg-paperdim flex items-center justify-center text-accent mb-1.5"><Icon name="doc" size={18} /></span>
                      <span className="text-[12px] font-medium text-inksoft group-hover:text-ink truncate w-full px-1">{f.file_name}</span>
                    </a>
                  );
                })}
              </div>
            </section>
          )}

          {/* Agent Profile Preview - Flush to the last card on the left side (Desktop) */}
          {activeOffer && (
            <div
              className="hidden lg:block"
              onMouseEnter={() => {
                if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
              }}
              onMouseLeave={() => {
                if (!pinnedOfferId) {
                  hoverTimeoutRef.current = setTimeout(() => {
                    setActiveOffer(null);
                  }, 600);
                }
              }}
            >
              <AgentProfilePreviewCard
                offer={activeOffer}
                router={router}
                isPinned={pinnedOfferId === activeOffer.id}
                onClose={handleClosePreview}
              />
            </div>
          )}
        </div>

        {/* Right Sidebar */}
        <aside className="space-y-6">
          {/* Project Details Card */}
          <div className="border border-line rounded-[14px] bg-surface p-6 space-y-5">
            <h3 className="font-display font-bold text-[16px] text-ink pb-1 border-b border-line">
              Project details
            </h3>

            {/* Location */}
            {p.location && (
              <>
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0">
                    <Icon name="pin" size={15} />
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wide text-inksoft">Location</div>
                    <div className="text-[14.5px] text-ink font-medium mt-0.5">{p.location}</div>
                  </div>
                </div>
                <div className="h-px bg-line" />
              </>
            )}

            {/* Deadline */}
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0">
                <Icon name="clock" size={15} />
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wide text-inksoft">Deadline</div>
                <div className="text-[14.5px] font-mono text-ink font-medium mt-0.5">{p.deadline}</div>
              </div>
            </div>

            <div className="h-px bg-line" />

            {/* Estimated work */}
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0">
                <Icon name="hourglass" size={15} />
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wide text-inksoft">Estimated work</div>
                <div className="text-[14.5px] font-mono text-ink font-medium mt-0.5">{p.workload}</div>
              </div>
            </div>

            <div className="h-px bg-line" />

            {/* Budget */}
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0">
                <Icon name="wallet" size={15} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] uppercase tracking-wide text-inksoft">Budget</div>
                <div className="text-[22px] font-bold font-mono text-accent mt-0.5 break-words">
                  {budgetLabel(p)}
                </div>
                {negotiable && (
                  <span className="inline-block mt-1 text-[11px] font-medium px-2 py-0.5 rounded-full border border-line text-inksoft bg-paperdim">
                    {negotiable}
                  </span>
                )}
              </div>
            </div>

            {/* Required skills */}
            {p.software?.length > 0 && (
              <>
                <div className="h-px bg-line" />
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent shrink-0">
                    <Icon name="bulb" size={15} />
                  </div>
                  <div className="flex-1">
                    <div className="text-[11px] uppercase tracking-wide text-inksoft mb-2">Required skills</div>
                    <div className="flex flex-wrap gap-2">
                      {p.software.map((s) => (
                        <span key={s} className="text-[12.5px] text-ink bg-paperdim px-3 py-1.5 rounded-[8px] border border-line">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Action Buttons */}
            <div className="pt-2 space-y-3">
              <MessageButtons
                project={p}
                ownerName={ownerName}
                router={router}
                supabase={supabase}
                onOfferSubmitted={fetchInterestedAgents}
              />
              <ReportButton
                type="project"
                targetId={p.id}
                supabase={supabase}
                viewerId={viewerId}
                ownerId={p.owner_id}
                variant="button"
                icon={<Icon name="flag" size={14} className="text-inksoft" />}
                label="Report Project"
                className={btnGhost + " w-full"}
              />
            </div>
          </div>

          {/* Offers list for the project owner */}
          <OffersList
            project={p}
            router={router}
            supabase={supabase}
            activeOffer={activeOffer}
            pinnedOfferId={pinnedOfferId}
            onHoverOffer={handleHoverOffer}
            onSelectOffer={handleSelectOffer}
          />

          {/* Delete Project (Owner Only) */}
          <DeleteButton project={p} router={router} supabase={supabase} />

          {/* Real Interested Agents Card */}
          <InterestedAgentsCard agents={interestedAgents} totalCount={totalOfferCount} />
        </aside>
      </div>
    </div>
  );
}

// Clean and simple social proof showing REAL interested agents
function InterestedAgentsCard({ agents = [], totalCount = 0 }) {
  const top3 = agents.slice(0, 3);

  return (
    <div className="border border-line rounded-[14px] bg-surface p-5 space-y-3">
      <div className="flex items-center gap-3">
        {top3.length > 0 ? (
          <div className="flex -space-x-2.5 shrink-0 overflow-hidden py-0.5">
            {top3.map((agent, idx) => (
              <div
                key={agent.agent_id || idx}
                className="w-8 h-8 rounded-full border-2 border-surface overflow-hidden bg-paperdim flex items-center justify-center"
                title={agent.display_name}
              >
                <Avatar
                  tag={initials(agent.display_name || "AG")}
                  size={30}
                  src={agent.avatar_url}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="w-8 h-8 rounded-full bg-paperdim border border-line flex items-center justify-center text-inksoft shrink-0">
            <Icon name="tag" size={14} />
          </div>
        )}

        <div className="text-[13px] text-ink font-medium leading-snug">
          {totalCount > 0 ? (
            <>
              <span className="font-semibold text-accent font-mono">
                {totalCount > 3 ? `${totalCount}+` : totalCount}
              </span>{" "}
              {totalCount === 1 ? "agent is" : "agents are"} interested in this project
            </>
          ) : (
            <span className="text-inksoft">Be the first agent to make an offer</span>
          )}
        </div>
      </div>
    </div>
  );
}

function ProjectGallery({ images, title, supabase }) {
  const scrollRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const slides = images.map((f) => ({
    id: f.id,
    url: supabase.storage.from("project-files").getPublicUrl(f.file_path).data.publicUrl,
  }));
  const last = slides.length - 1;

  function onScroll() {
    const el = scrollRef.current;
    if (!el || el.clientWidth === 0) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  }

  function goTo(i) {
    const el = scrollRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(i, last));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: "smooth" });
  }

  return (
    <>
      <div role="group" aria-label="Project images" className="relative rounded-[14px] overflow-hidden border border-line bg-surface">
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="no-scrollbar flex overflow-x-auto snap-x snap-mandatory"
        >
          {slides.map((s, i) => (
            <div key={s.id} className="snap-center shrink-0 w-full aspect-[16/10] bg-paper flex items-center justify-center overflow-hidden">
              <img
                src={s.url}
                alt={title + " image " + (i + 1)}
                className="w-full h-full object-contain cursor-pointer"
                draggable={false}
                onClick={() => setLightboxOpen(true)}
              />
            </div>
          ))}
        </div>

        {/* Counter Badge */}
        <div className="absolute top-3 right-3 px-2.5 py-1 rounded-[8px] bg-paper/80 border border-line text-ink text-[11.5px] font-mono flex items-center gap-1.5 z-10">
          <Icon name="image" size={12} className="text-inksoft" />
          <span>{index + 1} / {slides.length}</span>
        </div>

        {/* Expand / Lightbox Button */}
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          aria-label="Expand preview"
          title="Expand preview"
          className="absolute bottom-3 left-3 w-8 h-8 rounded-[8px] bg-paper/80 border border-line text-inksoft hover:text-ink flex items-center justify-center transition-colors z-10"
        >
          <Icon name="expand" size={14} />
        </button>

        {slides.length > 1 && (
          <>
            {index > 0 && (
              <button
                type="button"
                onClick={() => goTo(index - 1)}
                aria-label="Previous image"
                className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-paper/80 border border-line text-ink text-[18px] leading-none items-center justify-center hover:bg-paperdim transition-colors z-10"
              >
                ‹
              </button>
            )}
            {index < last && (
              <button
                type="button"
                onClick={() => goTo(index + 1)}
                aria-label="Next image"
                className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-paper/80 border border-line text-ink text-[18px] leading-none items-center justify-center hover:bg-paperdim transition-colors z-10"
              >
                ›
              </button>
            )}
            <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5 z-10">
              {slides.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={"Go to image " + (i + 1)}
                  className={`h-1.5 rounded-full transition-all ${i === index ? "w-5 bg-accent" : "w-1.5 bg-line"}`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Fullscreen Lightbox Modal */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-paper/95 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close"
            className="absolute top-5 right-5 w-9 h-9 rounded-full bg-surface border border-line text-ink hover:text-accent flex items-center justify-center transition-colors z-10"
          >
            <Icon name="x" size={18} />
          </button>
          <div className="max-w-5xl max-h-[90vh] w-full flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
            <img
              src={slides[index]?.url}
              alt={title}
              className="max-w-full max-h-[85vh] object-contain rounded-[14px] border border-line shadow-2xl bg-paper"
            />
          </div>
        </div>
      )}
    </>
  );
}

function MessageButtons({ project, ownerName, router, supabase, onOfferSubmitted }) {
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  if (user === undefined) return null;
  if (!user) {
    return (
      <div className="border border-line rounded-[10px] bg-paperdim p-3.5 text-[13px] text-inksoft text-center">
        Log in to make an offer on this project.
      </div>
    );
  }

  const isOwner = user.id === project.owner_id;

  async function goToThread() {
    if (isOwner) {
      router.push("/messages");
      return;
    }
    const threadId = await startOrOpenThread(supabase, {
      currentUserId: user.id,
      otherUserId: project.owner_id,
      project,
    });
    router.push(`/messages/${threadId}`);
  }

  if (isOwner) {
    return (
      <button onClick={goToThread} className={btnPrimary + " w-full h-11"}>
        View Messages
      </button>
    );
  }

  return (
    <div className="space-y-2.5">
      <OfferForm
        project={project}
        user={user}
        supabase={supabase}
        onOfferSubmitted={onOfferSubmitted}
      />
    </div>
  );
}

function OfferForm({ project, user, supabase, onOfferSubmitted }) {
  const router = useRouter();
  const [existingOffer, setExistingOffer] = useState(undefined);
  const [agentProfile, setAgentProfile] = useState(null);
  const [offersCount, setOffersCount] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState("");
  const [pitch, setPitch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [offerError, setOfferError] = useState("");

  useEffect(() => {
    supabase
      .from("offers")
      .select("*")
      .eq("project_id", project.id)
      .eq("agent_id", user.id)
      .maybeSingle()
      .then(({ data }) => setExistingOffer(data || null));

    if (user?.id) {
      supabase
        .from("profiles")
        .select("verification_status, verification_rejection_reason")
        .eq("id", user.id)
        .single()
        .then(({ data }) => setAgentProfile(data || null));

      supabase
        .from("offers")
        .select("id", { count: "exact", head: true })
        .eq("agent_id", user.id)
        .then(({ count }) => setOffersCount(count || 0));
    }
  }, [user?.id]);

  async function submitOffer(e) {
    e.preventDefault();
    setOfferError("");
    if (offersCount !== null && offersCount >= 1 && agentProfile && agentProfile.verification_status !== "verified") {
      alert("Identity Verification Required: You've used your 1 free proposal. Please verify your National ID or Student ID in your Profile.");
      router.push("/profile#nid-verification-section");
      return;
    }
    const amt = parseInt(amount, 10);
    const d = parseInt(days, 10);
    if (!amt || amt <= 0) {
      setOfferError("Please enter a valid price greater than 0.");
      return;
    }
    if (!d || d <= 0) {
      setOfferError("Please enter a valid delivery time in days.");
      return;
    }
    setSubmitting(true);
    try {
      const { data, error } = await supabase
        .from("offers")
        .insert({
          project_id: project.id,
          agent_id: user.id,
          amount: amt,
          delivery_days: d,
          pitch: pitch.trim(),
          status: "pending",
        })
        .select()
        .single();

      if (error) {
        console.error("Send offer error:", error);
        setOfferError(error.message || "Could not send offer. Please try again.");
        return;
      }

      setExistingOffer(data);
      setShowForm(false);
      if (onOfferSubmitted) onOfferSubmitted();

      // Notify project owner
      if (project.owner_id && project.owner_id !== user.id) {
        supabase.from("notifications").insert({
          user_id: project.owner_id,
          type: "offer",
          message: `💼 New proposal received on "${project.title}" (${money(amt)})`,
          link: `/projects/${project.id}`,
        }).then(() => {});
      }
    } catch (err) {
      console.error("Send offer exception:", err);
      setOfferError(err?.message || "Something went wrong while sending your offer.");
    } finally {
      setSubmitting(false);
    }
  }

  async function goToChat() {
    const threadId = await startOrOpenThread(supabase, {
      currentUserId: user.id,
      otherUserId: project.owner_id,
      project,
    });
    router.push(`/messages/${threadId}`);
  }

  if (existingOffer === undefined) return null;

  // 1 free proposal allowance before requiring ID verification
  if (offersCount !== null && offersCount >= 1 && agentProfile && agentProfile.verification_status !== "verified") {
    const isPending = agentProfile.verification_status === "pending";
    const isRejected = agentProfile.verification_status === "rejected";
    return (
      <div className="border border-line rounded-[14px] bg-paperdim p-4 text-center space-y-2.5">
        <div className="w-9 h-9 mx-auto rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center">
          <IconShieldCheck size={18} />
        </div>
        <div className="font-display font-bold text-[14px] text-ink">
          {isPending
            ? "Identity Verification Under Review"
            : isRejected
            ? "Identity Verification Declined"
            : "Identity Verification Required"}
        </div>
        <p className="text-[12px] text-inksoft leading-relaxed max-w-xs mx-auto">
          {isPending
            ? "Your National ID or Student ID is under review. You will be able to submit more offers once approved."
            : isRejected
            ? `Your verification was declined (${agentProfile.verification_rejection_reason || "Check details"}). Please update your ID in profile.`
            : "You have used your 1 free proposal. To submit more offers on projects, please verify your profile with a National ID or Student ID card."}
        </p>
        <button
          type="button"
          onClick={() => router.push("/profile#nid-verification-section")}
          className={btnPrimary + " w-full h-9 text-[12.5px] mt-1"}
        >
          {isPending ? "View Status in Profile" : "Verify Identity in Profile"}
        </button>
      </div>
    );
  }

  if (existingOffer) {
    const statusLabel = {
      pending: "Offer sent — waiting for a response",
      shortlisted: "You've been shortlisted!",
      declined: "This offer wasn't selected",
      accepted: "Your offer was accepted",
    }[existingOffer.status];

    return (
      <div className="border border-line rounded-[10px] px-4 py-3 text-[13px] text-ink bg-paperdim space-y-2">
        <div className="font-medium text-accent">
          {statusLabel}
        </div>
        <div className="text-inksoft text-[12px] font-mono">
          ৳{existingOffer.amount} · {existingOffer.delivery_days} day{existingOffer.delivery_days > 1 ? "s" : ""}
        </div>
        {(existingOffer.status === "shortlisted" || existingOffer.status === "accepted") && (
          <button onClick={goToChat} className={btnPrimary + " w-full h-9 text-[13px] mt-2"}>
            Go to chat
          </button>
        )}
      </div>
    );
  }

  if (project.status && project.status !== "open") {
    return (
      <div className="border border-line rounded-[10px] px-4 py-3 text-[13px] text-inksoft bg-paperdim">
        This project is no longer taking offers.
      </div>
    );
  }

  if (!showForm) {
    return (
      <button onClick={() => setShowForm(true)} className={btnPrimary + " w-full h-11 text-[14px]"}>
        <Icon name="send" size={15} /> Make an Offer
      </button>
    );
  }

  return (
    <form onSubmit={submitOffer} className="border border-line rounded-[14px] bg-paperdim p-4 space-y-3.5">
      <div>
        <label className="text-[12px] text-inksoft mb-1 block">Your price (৳)</label>
        <input
          required
          type="number"
          name="offerAmount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="e.g. 15000"
          className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper focus:outline-none focus:border-accent"
        />
      </div>
      <div>
        <label className="text-[12px] text-inksoft mb-1 block">Delivery time (days)</label>
        <input
          required
          type="number"
          name="offerDeliveryDays"
          value={days}
          onChange={(e) => setDays(e.target.value)}
          placeholder="e.g. 5"
          className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper focus:outline-none focus:border-accent"
        />
      </div>
      <div>
        <label className="text-[12px] text-inksoft mb-1 block">Short pitch</label>
        <textarea
          name="offerPitch"
          value={pitch}
          onChange={(e) => setPitch(e.target.value)}
          rows={2}
          placeholder="Why you're a good fit…"
          className="w-full px-3 py-2 rounded-[8px] border border-line text-[13.5px] text-ink resize-none bg-paper focus:outline-none focus:border-accent"
        />
      </div>
      {offerError && (
        <div className="text-[12.5px] text-red-500 bg-red-500/10 border border-red-500/25 rounded-[8px] px-3 py-2">
          {offerError}
        </div>
      )}
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={submitting} className={btnPrimary + " flex-1"}>
          {submitting ? "Sending…" : "Send Offer"}
        </button>
        <button type="button" onClick={() => setShowForm(false)} className={btnGhost}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function DeleteButton({ project, router, supabase }) {
  const [user, setUser] = useState(undefined);
  const [isAdmin, setIsAdmin] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isHidden, setIsHidden] = useState(project.status === "hidden");
  const [hiding, setHiding] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const u = data?.user || null;
      setUser(u);
      if (u) {
        const admin = await checkIsAdmin(supabase);
        setIsAdmin(admin);
      }
    });
  }, []);

  const isOwner = user && user.id === project.owner_id;
  if (!user || (!isOwner && !isAdmin)) return null;

  async function handleToggleHide() {
    const nextHidden = !isHidden;
    const confirmMsg = nextHidden
      ? `Admin: Hide post "${project.title}" from public feed?`
      : `Admin: Restore and unhide post "${project.title}" to public feed?`;
    if (!window.confirm(confirmMsg)) return;
    setHiding(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_set_project_hidden", {
        p_project: project.id,
        p_hide: nextHidden,
        p_reason: nextHidden ? "Hidden by admin from project page" : "",
      });
      if (rpcErr) {
        console.warn("admin_set_project_hidden RPC fallback:", rpcErr.message);
        const { error: updErr } = await supabase
          .from("projects")
          .update({ status: nextHidden ? "hidden" : "open" })
          .eq("id", project.id);
        if (updErr) throw updErr;
      }
      setIsHidden(nextHidden);
      project.status = nextHidden ? "hidden" : "open";
      window.alert(nextHidden ? "Post is now hidden from the public feed." : "Post has been restored and is now visible.");
    } catch (err) {
      window.alert("Failed to update post visibility: " + (err.message || "Unknown error"));
    } finally {
      setHiding(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      // 1. Try atomic admin_delete_project RPC first (handles foreign keys & cascade safely)
      const { error: rpcErr } = await supabase.rpc("admin_delete_project", {
        p_project_id: project.id,
      });

      if (rpcErr) {
        console.warn("admin_delete_project RPC fallback:", rpcErr.message);
        // Fallback: direct table delete
        const { error: delErr } = await supabase.from("projects").delete().eq("id", project.id);
        if (delErr) {
          const msg = delErr.message?.includes("permission denied") || rpcErr.message?.includes("function") || rpcErr.code === "PGRST202"
            ? "Database deletion procedure not installed in Supabase yet. Please run the SQL setup script in your Supabase SQL Editor (see supabase/admin-complete-setup.sql)."
            : delErr.message;
          window.alert("Failed to delete project: " + msg);
          setDeleting(false);
          return;
        }
      }

      // Notify admins of project cancellation/deletion
      await notifyAdmins(supabase, {
        message: `🗑️ Post deleted: "${project.title}" by ${isAdmin && !isOwner ? "Admin" : "owner"} (${user.email || user.id}).`,
        link: "/admin/overview",
      });

      router.push(isAdmin && !isOwner ? "/" : "/dashboard");
    } catch (err) {
      console.error("Delete error:", err);
      window.alert("Failed to delete post: " + (err.message || "Unknown error"));
      setDeleting(false);
    }
  }

  if (confirming) {
    return (
      <div className={`border rounded-[14px] p-4 text-center space-y-3 ${
        isAdmin && !isOwner
          ? "border-red-500/40 bg-red-950/30"
          : "border-red-500/30 bg-red-950/20"
      }`}>
        {isAdmin && !isOwner && (
          <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-red-400">
            <span>🛡️ Admin Action</span>
          </div>
        )}
        <p className="text-[13px] text-red-300">
          {isAdmin && !isOwner
            ? `Admin: Permanently delete post "${project.title}"? This cannot be undone.`
            : "Delete this project? This can't be undone."}
        </p>
        <div className="flex gap-2 justify-center">
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="bg-red-600 hover:bg-red-500 text-white text-[13px] font-medium px-4 py-2 rounded-[8px] disabled:opacity-50 transition-colors"
          >
            {deleting ? "Deleting…" : isAdmin && !isOwner ? "Yes, delete (Admin)" : "Yes, delete"}
          </button>
          <button
            onClick={() => setConfirming(false)}
            className="border border-line hover:bg-paperdim text-ink text-[13px] font-medium px-4 py-2 rounded-[8px] transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {isAdmin && (
        <div className="p-3 rounded-[10px] border border-amber-500/30 bg-amber-500/10 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-amber-500">
            <span>🛡️ Admin Moderation</span>
            <span className={`px-1.5 py-0.5 rounded text-[10px] ${isHidden ? "bg-amber-500/20 text-amber-400 border border-amber-500/40" : "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"}`}>
              {isHidden ? "Hidden from feed" : "Visible in feed"}
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleHide}
            disabled={hiding}
            className={`w-full py-2 px-3 rounded-[8px] border text-[12.5px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
              isHidden
                ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-400 hover:bg-emerald-900/30"
                : "border-amber-500/40 bg-amber-950/20 text-amber-300 hover:bg-amber-900/30"
            }`}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
              <line x1="1" y1="1" x2="23" y2="23"></line>
            </svg>
            <span>{hiding ? "Updating…" : isHidden ? "Unhide / Restore Post (Admin)" : "Hide this Post (Admin)"}</span>
          </button>
        </div>
      )}

      <button
        onClick={() => setConfirming(true)}
        className={`w-full text-[12.5px] transition-colors text-center ${
          isAdmin && !isOwner
            ? "py-2 px-3 rounded-[8px] border border-red-500/30 bg-red-950/20 text-red-400 hover:bg-red-900/30 hover:border-red-500 font-medium flex items-center justify-center gap-1.5"
            : "text-inksoft hover:text-red-400 underline"
        }`}
      >
        {isAdmin && !isOwner ? (
          <>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
            <span>Delete this post (Admin)</span>
          </>
        ) : (
          "Delete this project"
        )}
      </button>
    </div>
  );
}

function OffersList({ project, router, supabase, activeOffer, pinnedOfferId, onHoverOffer, onSelectOffer }) {
  const [user, setUser] = useState(undefined);
  const [offers, setOffers] = useState([]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  useEffect(() => {
    if (!user || user.id !== project.owner_id) return;

    function loadOffers() {
      supabase
        .from("offers")
        .select("*, profiles(id, display_name, avatar_url, rating_sum, rating_count, specialty, agent_code, bio, skills, completed_count, email_verified)")
        .eq("project_id", project.id)
        .order("created_at", { ascending: false })
        .then(({ data }) => setOffers(data || []));
    }

    loadOffers();

    const channel = supabase
      .channel(`offers-list-${project.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "offers", filter: `project_id=eq.${project.id}` },
        () => {
          loadOffers();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, project.id]);

  if (!user || user.id !== project.owner_id) return null;
  if (offers.length === 0) return null;

  async function updateStatus(offerId, status) {
    await supabase.from("offers").update({ status }).eq("id", offerId);
    setOffers((cur) => cur.map((o) => (o.id === offerId ? { ...o, status } : o)));
  }

  async function startChat(agentId) {
    const threadId = await startOrOpenThread(supabase, {
      currentUserId: project.owner_id,
      otherUserId: agentId,
      project,
    });
    router.push(`/messages/${threadId}`);
  }

  return (
    <div className="border border-line rounded-[14px] bg-surface p-5 space-y-3.5">
      <h3 className="font-display font-bold text-[15px] text-ink">Offers ({offers.length})</h3>
      {offers.map((o) => {
        const rating = o.profiles?.rating_count ? (o.profiles.rating_sum / o.profiles.rating_count).toFixed(1) : null;
        const isSelected = activeOffer?.id === o.id || pinnedOfferId === o.id;

        return (
          <div
            key={o.id}
            onClick={() => onSelectOffer && onSelectOffer(o)}
            onMouseEnter={() => onHoverOffer && onHoverOffer(o)}
            onMouseLeave={() => onHoverOffer && onHoverOffer(null)}
            className={`border rounded-[10px] p-3 space-y-2 bg-paperdim transition-all cursor-pointer ${
              isSelected
                ? "border-accent ring-1 ring-accent/30 bg-surface shadow-sm"
                : "border-line hover:border-inksoft/40"
            }`}
          >
            <div className="flex items-center gap-2">
              <Avatar tag={initials(o.profiles?.display_name || "Agent")} size={28} src={o.profiles?.avatar_url} />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium text-ink truncate">{o.profiles?.display_name}</div>
                {o.profiles?.specialty && <div className="text-[11px] text-inksoft truncate">{o.profiles.specialty}</div>}
              </div>
              {rating && <div className="text-[12px] text-ink shrink-0"><span aria-hidden="true">⭐</span> {rating}</div>}
            </div>
            <div className="flex items-center gap-3 text-[13px] font-mono text-ink">
              <span>৳{o.amount}</span>
              <span className="text-inksoft">·</span>
              <span>{o.delivery_days}d</span>
            </div>
            {o.pitch && <p className="text-[12.5px] text-inksoft leading-relaxed line-clamp-3 break-words">{o.pitch}</p>}

            {/* Direct preview on mobile devices when clicked */}
            {isSelected && (
              <div
                className="lg:hidden pt-3 border-t border-line"
                onClick={(e) => e.stopPropagation()}
              >
                <AgentProfilePreviewCard
                  offer={o}
                  router={router}
                  isPinned={true}
                  onClose={(e) => {
                    e?.stopPropagation();
                    onSelectOffer && onSelectOffer(o);
                  }}
                />
              </div>
            )}

            {o.status === "pending" && (
              <div className="flex items-center gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    updateStatus(o.id, "shortlisted");
                    startChat(o.agent_id);
                  }}
                  className="btn-press flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-[8px] bg-ink text-paper hover:bg-accent hover:text-paper text-[12.5px] font-medium transition-colors whitespace-nowrap"
                >
                  Shortlist &amp; Chat
                </button>
                <button
                  type="button"
                  onClick={() => updateStatus(o.id, "declined")}
                  className="btn-press inline-flex items-center justify-center py-2 px-3 rounded-[8px] border border-line text-inksoft hover:text-ink hover:border-ink text-[12.5px] font-medium transition-colors"
                >
                  Decline
                </button>
              </div>
            )}
            {o.status === "shortlisted" && (
              <button
                type="button"
                onClick={() => startChat(o.agent_id)}
                className="btn-press w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-[8px] bg-ink text-paper hover:bg-accent hover:text-paper text-[12.5px] font-medium transition-colors"
              >
                Open Chat
              </button>
            )}
            {o.status === "declined" && (
              <div className="text-[11.5px] text-inksoft">Declined</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Agent profile preview card that renders flush on the left wide side when hovering an offer
function AgentProfilePreviewCard({ offer, router, isPinned, onClose }) {
  const profile = offer?.profiles || {};
  const [skillScores, setSkillScores] = useState([]);
  const supabase = createClient();
  const rating = profile.rating_count
    ? (profile.rating_sum / profile.rating_count).toFixed(1)
    : null;

  useEffect(() => {
    if (!offer?.agent_id) return;
    supabase
      .rpc("get_experts_skill_scores", { expert_ids: [offer.agent_id] })
      .then(({ data, error }) => {
        if (!error && Array.isArray(data)) {
          setSkillScores(data);
        }
      })
      .catch(() => {});
  }, [offer?.agent_id]);

  return (
    <section className="border border-line rounded-[14px] bg-surface p-6 shadow-sm transition-all animate-in fade-in duration-200 relative">
      <div className="flex items-center justify-between pb-3 mb-5 border-b border-line">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-accent" />
          <span className="text-[11.5px] font-mono uppercase tracking-wide text-accent font-semibold">
            Applicant Profile Preview {isPinned && "• Pinned"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push(`/agents/${offer.agent_id}`)}
            className={btnText + " text-[12.5px] font-medium"}
          >
            View full profile ↗
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Close preview"
              className="text-inksoft hover:text-ink p-1 rounded hover:bg-paperdim transition-colors"
            >
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-5">
        <div className="shrink-0 self-start">
          <Avatar
            tag={initials(profile.display_name || "Agent")}
            size={72}
            src={profile.avatar_url}
          />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="font-display font-extrabold text-[22px] text-ink break-words">
              {profile.display_name}
            </h3>
            {profile.agent_code && (
              <span className="text-[12px] font-mono text-inksoft bg-paperdim px-2 py-0.5 rounded-[4px] border border-line">
                {profile.agent_code}
              </span>
            )}
            {profile.email_verified && <VerifiedBadge verified={true} />}
          </div>

          {profile.specialty && (
            <p className="text-[14px] text-accent font-medium mt-1">
              {profile.specialty}
            </p>
          )}

          <div className="flex flex-wrap gap-6 mt-3.5 pt-3 border-t border-line">
            <div>
              <div className="flex items-center gap-1.5 text-[17px] font-display font-bold text-ink">
                <span className="text-accent text-[15px]">★</span>
                {rating || "New"}
              </div>
              <div className="text-[11px] text-inksoft">Rating ({profile.rating_count || 0})</div>
            </div>
            <div>
              <div className="text-[17px] font-display font-bold text-ink">
                {profile.completed_count || 0}
              </div>
              <div className="text-[11px] text-inksoft">Completed projects</div>
            </div>
            <div>
              <div className="text-[17px] font-mono font-bold text-accent">
                ৳{offer.amount}
              </div>
              <div className="text-[11px] text-inksoft">Proposed price ({offer.delivery_days}d)</div>
            </div>
          </div>

          {profile.bio && (
            <p className="text-[13.5px] text-inksoft leading-relaxed mt-4 line-clamp-3 break-words">
              {profile.bio}
            </p>
          )}

          {skillScores.length > 0 && (
            <div className="mt-4 pt-4 border-t border-line">
              <div className="text-[11px] font-mono uppercase tracking-wider text-inksoft mb-2">
                Top Skills
              </div>
              <SkillScores scores={skillScores} variant="compact" />
            </div>
          )}

          {offer.pitch && (
            <div className="mt-3.5 p-3 rounded-[8px] bg-paperdim border border-line text-[13px] text-ink leading-relaxed">
              <span className="text-[11px] uppercase tracking-wide text-inksoft block mb-1 font-mono">
                Pitch for this project
              </span>
              &ldquo;{offer.pitch}&rdquo;
            </div>
          )}

          {profile.skills?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-4">
              {profile.skills.map((s) => (
                <span
                  key={s}
                  className="text-[12px] text-ink bg-paperdim px-2.5 py-1 rounded-[6px] border border-line"
                >
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
