"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { Avatar, Pill, initials, SKILL_OPTIONS, IconStar, IconDot, VerificationStatusBadge } from "../../components/ui";
import NidVerificationManager from "../../components/NidVerificationManager";
import ProfileCompleteness from "../../components/ProfileCompleteness";
import VerifiedBadge from "../../components/VerifiedBadge";
import PortfolioManager from "../../components/PortfolioManager";
import EducationManager from "../../components/EducationManager";
import SkillScores from "../../components/SkillScores";
import { Icon, btnGhost, btnPrimary, btnText } from "../../components/ProfileIcons";
import { BD_DISTRICTS } from "../../lib/districts";

const BUCKET = "project-files";
const MAX_MB = 5;

const COMPANY_TYPES = [
  "Architecture studio",
  "Interior design",
  "Urban planning",
  "Visualisation studio",
  "Construction/engineering",
  "Other",
];

function safeName(name) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function scrollToId(id) {
  setTimeout(() => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 60);
}

export default function ProfilePage() {
  const supabase = createClient();
  const router = useRouter();
  const avatarInputRef = useRef(null);
  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [skillScores, setSkillScores] = useState([]);
  const [editing, setEditing] = useState(false);
  const [draftSkills, setDraftSkills] = useState([]);

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [nameError, setNameError] = useState("");
  const [savingName, setSavingName] = useState(false);

  const [editingBio, setEditingBio] = useState(false);
  const [draftBio, setDraftBio] = useState("");
  const [draftSpecialty, setDraftSpecialty] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState("");
  const [emailMsg, setEmailMsg] = useState("");
  const [portfolioCount, setPortfolioCount] = useState(0);
  const [educationCount, setEducationCount] = useState(0);

  // Firm state
  const [firm, setFirm] = useState(null);
  const [editingFirm, setEditingFirm] = useState(false);
  const [savingFirm, setSavingFirm] = useState(false);
  const [firmError, setFirmError] = useState("");
  const [draftFirm, setDraftFirm] = useState({
    company_name: "",
    company_type: COMPANY_TYPES[0],
    district: BD_DISTRICTS[0] || "Dhaka",
    website: "",
    company_email: "",
    contact_person_name: "",
    contact_person_role: "",
    year_founded: "",
    description: "",
  });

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
      .then(async ({ data }) => {
        if (!data) return;
        if (data.account_type === "pending_onboarding") {
          router.push("/onboarding");
          return;
        }
        setProfile(data);
        setDraftSkills(data?.skills || []);
        setDraftBio(data?.bio || "");
        setDraftSpecialty(data?.specialty || "");
        setDraftName(data?.display_name || "");

        // Load skill scores for this user
        supabase
          .rpc("get_experts_skill_scores", { expert_ids: [user.id] })
          .then(({ data: scores, error: scErr }) => {
            if (!scErr && Array.isArray(scores)) setSkillScores(scores);
          })
          .catch(() => {});

        // Fetch firm details if firm account or if firm record exists
        const { data: firmData } = await supabase
          .from("firms")
          .select("*")
          .eq("profile_id", user.id)
          .maybeSingle();

        // Also check profile_verifications status
        const { data: verifData } = await supabase
          .from("profile_verifications")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle();

        // Self-heal verification status:
        // If either firm is verified or ID is verified, profile is verified
        const isActuallyVerified =
          firmData?.verification_status === "verified" ||
          verifData?.status === "verified";

        if (isActuallyVerified && data.verification_status !== "verified") {
          data.verification_status = "verified";
          data.verified_at = new Date().toISOString();
          setProfile({ ...data });
          await supabase
            .from("profiles")
            .update({
              verification_status: "verified",
              verification_rejection_reason: null,
              verified_at: data.verified_at,
            })
            .eq("id", user.id);

          if (verifData && verifData.status === "pending") {
            await supabase
              .from("profile_verifications")
              .update({ status: "verified", reviewed_at: new Date().toISOString() })
              .eq("id", verifData.id);
          }
        } else if (!verifData && (!firmData || firmData?.verification_status !== "pending") && data.verification_status === "pending") {
          data.verification_status = "unverified";
          setProfile({ ...data });
          await supabase
            .from("profiles")
            .update({ verification_status: "unverified" })
            .eq("id", user.id);
        }

        if (firmData) {
          setFirm(firmData);
          setDraftFirm({
            company_name: firmData.company_name || data.display_name || "",
            company_type: firmData.company_type || COMPANY_TYPES[0],
            district: firmData.district || BD_DISTRICTS[0] || "Dhaka",
            website: firmData.website || "",
            company_email: firmData.company_email || user.email || "",
            contact_person_name: firmData.contact_person_name || "",
            contact_person_role: firmData.contact_person_role || "",
            year_founded: firmData.year_founded ? String(firmData.year_founded) : "",
            description: firmData.description || "",
          });
        } else {
          setDraftFirm((cur) => ({
            ...cur,
            company_name: data.display_name || "",
            company_email: user.email || "",
          }));
        }
      });
  }, [user]);

  const toggleSkill = (s) => setDraftSkills((cur) => cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]);

  const saveSkills = async () => {
    await supabase.from("profiles").update({ skills: draftSkills }).eq("id", user.id);
    setProfile((p) => ({ ...p, skills: draftSkills }));
    setEditing(false);
  };

  const toggleAvailable = async () => {
    const next = !profile.available_for_work;
    await supabase.from("profiles").update({ available_for_work: next }).eq("id", user.id);
    setProfile((p) => ({ ...p, available_for_work: next }));
  };

  const saveBio = async () => {
    await supabase.from("profiles").update({ bio: draftBio.trim(), specialty: draftSpecialty.trim() }).eq("id", user.id);
    setProfile((p) => ({ ...p, bio: draftBio.trim(), specialty: draftSpecialty.trim() }));
    setEditingBio(false);
  };

  async function saveName() {
    const name = draftName.trim().replace(/\s+/g, " ");
    if (name.length < 2) { setNameError("Name must be at least 2 characters."); return; }
    if (name.length > 50) { setNameError("Name must be 50 characters or fewer."); return; }
    setSavingName(true);
    setNameError("");
    const { error } = await supabase.from("profiles").update({ display_name: name }).eq("id", user.id);
    setSavingName(false);
    if (error) { setNameError("Could not save. Please try again."); return; }
    setProfile((p) => ({ ...p, display_name: name }));
    setEditingName(false);
  }

  async function saveFirmProfile() {
    setFirmError("");
    if (!draftFirm.company_name.trim() || draftFirm.company_name.trim().length < 3) {
      setFirmError("Company name must be at least 3 characters.");
      return;
    }
    if (!draftFirm.contact_person_name.trim()) {
      setFirmError("Contact person name is required.");
      return;
    }
    if (!draftFirm.contact_person_role.trim()) {
      setFirmError("Contact person role is required.");
      return;
    }

    setSavingFirm(true);

    const cleanWebsite = draftFirm.website.trim()
      ? draftFirm.website.trim().startsWith("http")
        ? draftFirm.website.trim()
        : `https://${draftFirm.website.trim()}`
      : "";

    const payload = {
      profile_id: user.id,
      company_name: draftFirm.company_name.trim(),
      company_type: draftFirm.company_type,
      district: draftFirm.district,
      website: cleanWebsite,
      company_email: draftFirm.company_email.trim().toLowerCase() || user.email,
      contact_person_name: draftFirm.contact_person_name.trim(),
      contact_person_role: draftFirm.contact_person_role.trim(),
      year_founded: draftFirm.year_founded ? parseInt(draftFirm.year_founded, 10) : null,
      description: draftFirm.description.trim(),
      verification_status: firm?.verification_status || "pending",
    };

    const { data: updatedFirm, error: err } = await supabase
      .from("firms")
      .upsert(payload, { onConflict: "profile_id" })
      .select()
      .single();

    if (err) {
      setFirmError(err.message || "Could not save company profile.");
      setSavingFirm(false);
      return;
    }

    // Update profile display_name
    await supabase.from("profiles").update({ display_name: draftFirm.company_name.trim() }).eq("id", user.id);
    setProfile((p) => ({ ...p, display_name: draftFirm.company_name.trim() }));
    setFirm(updatedFirm);

    // Notify admins and firm about the firm profile update/submission
    try {
      const { error: rpcErr } = await supabase.rpc("notify_firm_verification_request", {
        p_firm_name: draftFirm.company_name.trim(),
        p_firm_user_id: user.id,
      });

      if (rpcErr) {
        // Fallback: direct insert for known admin profiles
        const { data: admins } = await supabase
          .from("profiles")
          .select("id")
          .or("agent_code.ilike.AG-ADMIN%,display_name.ilike.%admin%");

        if (admins && admins.length > 0) {
          const notifs = admins.map((a) => ({
            user_id: a.id,
            message: `Firm verification request: "${draftFirm.company_name.trim()}" submitted company details for review.`,
            link: "/admin/firms",
          }));
          await supabase.from("notifications").insert(notifs);
        }
      }
    } catch (notifErr) {
      console.warn("Admin notification warning:", notifErr);
    }

    setSavingFirm(false);
    setEditingFirm(false);
  }

  async function uploadAvatar(file) {
    if (!file) return;
    setAvatarMsg("");
    if (!file.type.startsWith("image/") || file.size > MAX_MB * 1024 * 1024) {
      setAvatarMsg("Use an image file under " + MAX_MB + " MB.");
      return;
    }
    setUploadingAvatar(true);
    const path = `avatars/${user.id}/${Date.now()}-${safeName(file.name)}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file);
    if (!error) {
      const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
      await supabase.from("profiles").update({ avatar_url: data.publicUrl }).eq("id", user.id);
      setProfile((p) => ({ ...p, avatar_url: data.publicUrl }));
    } else {
      setAvatarMsg("Could not upload the photo. Please try again.");
    }
    setUploadingAvatar(false);
  }

  async function resendConfirmation() {
    setEmailMsg("");
    const { error } = await supabase.auth.resend({ type: "signup", email: user.email });
    setEmailMsg(error ? error.message : "We sent a new confirmation email to " + user.email + ".");
  }

  function handleAction(key) {
    if (key === "photo") {
      if (avatarInputRef.current) avatarInputRef.current.click();
    } else if (key === "email") {
      resendConfirmation();
    } else if (key === "headline" || key === "bio") {
      setDraftBio(profile.bio || "");
      setDraftSpecialty(profile.specialty || "");
      setEditingBio(true);
      scrollToId("bio-section");
    } else if (key === "skills") {
      setDraftSkills(profile.skills || []);
      setEditing(true);
      scrollToId("skills-section");
    } else if (key === "portfolio") {
      scrollToId("portfolio-section");
    } else if (key === "education") {
      scrollToId("education-section");
    } else if (key === "identity" || key === "nid" || key === "verification") { scrollToId("nid-verification-section"); }
  }

  if (!user || !profile) return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">Loading{"\u2026"}</div>;

  const rating = profile.rating_count ? (profile.rating_sum / profile.rating_count).toFixed(1) : "\u2014";
  const verified = !!(profile.email_verified || user.email_confirmed_at);
  const isFirm = profile.account_type === "firm";
  const isFirmVerified = firm?.verification_status === "verified";
  const isFirmPending = firm?.verification_status === "pending" || (!firm && isFirm);
  const isFirmRejected = firm?.verification_status === "rejected";

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8 space-y-6">
      {/* 1. Completeness Meter: HIDDEN FOR FIRMS */}
      {!isFirm && (
        <div>
          <ProfileCompleteness
            profile={{ ...profile, email_verified: verified }}
            portfolioCount={portfolioCount}
            educationCount={educationCount}
            onAction={handleAction}
          />
          {emailMsg && <p className="text-[12.5px] text-accent mt-3">{emailMsg}</p>}
          {avatarMsg && <p className="text-[12.5px] text-red-500 mt-3">{avatarMsg}</p>}
        </div>
      )}

      {/* 2. Firm Verification Status Notice (shown for firm accounts) */}
      {isFirm && isFirmPending && (
        <div className="p-4 rounded-[8px] bg-amber-500/10 border border-amber-500/25 text-amber-500 text-[13px] flex items-start gap-3">
          <div className="mt-0.5 shrink-0">
            <Icon name="shield" size={16} />
          </div>
          <div>
            <strong className="block font-semibold">Firm Account Pending Review</strong>
            <p className="text-[12.5px] text-inksoft mt-0.5">
              Your company profile has been submitted and is currently being inspected by our administration team.
              Posting projects, sending invitations, and contacting talent will be unlocked once approved.
            </p>
          </div>
        </div>
      )}

      {isFirm && isFirmRejected && (
        <div className="p-4 rounded-[8px] bg-red-500/10 border border-red-500/25 text-red-500 text-[13px] flex items-start gap-3">
          <div className="mt-0.5 shrink-0">
            <Icon name="shield" size={16} />
          </div>
          <div>
            <strong className="block font-semibold">Firm Verification Not Approved</strong>
            <p className="text-[12.5px] text-inksoft mt-0.5">
              Reason: {firm?.rejection_reason || "Company information could not be verified."}
            </p>
          </div>
        </div>
      )}

      {/* 3. Main Profile Section */}
      {isFirm ? (
        /* ================= FIRM ACCOUNT VIEW ================= */
        <section className="border border-line rounded-[14px] bg-surface p-6 md:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row gap-6">
            <div className="relative shrink-0 self-start">
              <Avatar tag={initials(firm?.company_name || profile.display_name)} size={92} src={profile.avatar_url} />
              <label className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-ink text-paper flex items-center justify-center cursor-pointer border-2 border-surface" title="Change company logo">
                {uploadingAvatar ? <span className="text-[13px]">{"\u2026"}</span> : <Icon name="camera" size={15} />}
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => { uploadAvatar(e.target.files?.[0]); e.target.value = ""; }}
                />
              </label>
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-display font-extrabold text-[26px] sm:text-[28px] text-ink break-words">
                  {firm?.company_name || profile.display_name}
                </h1>
                {isFirmVerified ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border border-emerald-500 text-emerald-500 bg-emerald-500/10">
                    <Icon name="check" size={12} /> Verified Firm
                  </span>
                ) : isFirmRejected ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border border-red-500 text-red-500 bg-red-500/10">
                    Rejected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border border-amber-500 text-amber-500 bg-amber-500/10">
                    Pending Verification
                  </span>
                )}
                {!editingFirm && (
                  <button
                    type="button"
                    className={btnText}
                    onClick={() => {
                      setDraftFirm({
                        company_name: firm?.company_name || profile.display_name || "",
                        company_type: firm?.company_type || COMPANY_TYPES[0],
                        district: firm?.district || BD_DISTRICTS[0] || "Dhaka",
                        website: firm?.website || "",
                        company_email: firm?.company_email || user.email || "",
                        contact_person_name: firm?.contact_person_name || "",
                        contact_person_role: firm?.contact_person_role || "",
                        year_founded: firm?.year_founded ? String(firm.year_founded) : "",
                        description: firm?.description || "",
                      });
                      setEditingFirm(true);
                    }}
                  >
                    <Icon name="pencil" size={14} /> Edit company
                  </button>
                )}
              </div>

              {firm && (
                <p className="text-[13.5px] text-accent font-medium mt-1">
                  {firm.company_type} • {firm.district}
                  {firm.year_founded ? ` • Est. ${firm.year_founded}` : ""}
                </p>
              )}

              {/* Company Metadata overview */}
              {firm && !editingFirm && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-paperdim/50 rounded-[6px] p-3.5 border border-line text-[12.5px] mt-4">
                  <div>
                    <span className="text-[11px] uppercase tracking-wide text-inksoft block">Company Email</span>
                    <span className="text-ink font-mono">{firm.company_email || user.email}</span>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase tracking-wide text-inksoft block">Website</span>
                    {firm.website ? (
                      <a href={firm.website} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline font-mono break-all">
                        {firm.website}
                      </a>
                    ) : (
                      <span className="text-inksoft italic">None provided</span>
                    )}
                  </div>
                  <div>
                    <span className="text-[11px] uppercase tracking-wide text-inksoft block">Contact Person</span>
                    <span className="text-ink font-medium">
                      {firm.contact_person_name} ({firm.contact_person_role})
                    </span>
                  </div>
                </div>
              )}

              {/* Firm Description / About Section */}
              {!editingFirm && (
                <div className="border-t border-line mt-5 pt-4">
                  <h4 className="text-[12px] font-medium text-inksoft uppercase tracking-wide mb-1">About Company</h4>
                  <p className="text-[13.5px] text-inksoft leading-relaxed break-words whitespace-pre-wrap">
                    {firm?.description || "No company description provided yet."}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Inline Edit Firm Form */}
          {editingFirm && (
            <div className="border-t border-line pt-6 space-y-4">
              <h3 className="font-display font-bold text-[16px] text-ink">Edit Company Information</h3>
              {firmError && <p className="text-[12.5px] text-red-500">{firmError}</p>}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[12px] text-inksoft block mb-1">Company Name *</label>
                  <input
                    value={draftFirm.company_name}
                    onChange={(e) => setDraftFirm({ ...draftFirm, company_name: e.target.value })}
                    className="w-full h-10 px-3 rounded-[6px] border border-line text-[13.5px] text-ink bg-paper"
                  />
                </div>
                <div>
                  <label className="text-[12px] text-inksoft block mb-1">Company Type *</label>
                  <select
                    value={draftFirm.company_type}
                    onChange={(e) => setDraftFirm({ ...draftFirm, company_type: e.target.value })}
                    className="w-full h-10 px-3 rounded-[6px] border border-line text-[13.5px] text-ink bg-paper"
                  >
                    {COMPANY_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[12px] text-inksoft block mb-1">District *</label>
                  <select
                    value={draftFirm.district}
                    onChange={(e) => setDraftFirm({ ...draftFirm, district: e.target.value })}
                    className="w-full h-10 px-3 rounded-[6px] border border-line text-[13.5px] text-ink bg-paper"
                  >
                    {BD_DISTRICTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[12px] text-inksoft block mb-1">Website (optional)</label>
                  <input
                    value={draftFirm.website}
                    onChange={(e) => setDraftFirm({ ...draftFirm, website: e.target.value })}
                    placeholder="https://company.com"
                    className="w-full h-10 px-3 rounded-[6px] border border-line text-[13.5px] text-ink bg-paper"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[12px] text-inksoft block mb-1">Contact Person Name *</label>
                  <input
                    value={draftFirm.contact_person_name}
                    onChange={(e) => setDraftFirm({ ...draftFirm, contact_person_name: e.target.value })}
                    className="w-full h-10 px-3 rounded-[6px] border border-line text-[13.5px] text-ink bg-paper"
                  />
                </div>
                <div>
                  <label className="text-[12px] text-inksoft block mb-1">Contact Person Role *</label>
                  <input
                    value={draftFirm.contact_person_role}
                    onChange={(e) => setDraftFirm({ ...draftFirm, contact_person_role: e.target.value })}
                    placeholder="e.g. Principal Architect"
                    className="w-full h-10 px-3 rounded-[6px] border border-line text-[13.5px] text-ink bg-paper"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[12px] text-inksoft block mb-1">Company Email</label>
                  <input
                    type="email"
                    value={draftFirm.company_email}
                    onChange={(e) => setDraftFirm({ ...draftFirm, company_email: e.target.value })}
                    className="w-full h-10 px-3 rounded-[6px] border border-line text-[13.5px] text-ink bg-paper"
                  />
                </div>
                <div>
                  <label className="text-[12px] text-inksoft block mb-1">Year Founded (optional)</label>
                  <input
                    type="number"
                    value={draftFirm.year_founded}
                    onChange={(e) => setDraftFirm({ ...draftFirm, year_founded: e.target.value })}
                    placeholder="e.g. 2018"
                    className="w-full h-10 px-3 rounded-[6px] border border-line text-[13.5px] text-ink bg-paper"
                  />
                </div>
              </div>

              <div>
                <label className="text-[12px] text-inksoft block mb-1">Description (max 500 chars)</label>
                <textarea
                  rows={3}
                  value={draftFirm.description}
                  onChange={(e) => setDraftFirm({ ...draftFirm, description: e.target.value.slice(0, 500) })}
                  className="w-full px-3 py-2 rounded-[6px] border border-line text-[13.5px] text-ink bg-paper resize-none"
                />
              </div>

              <div className="flex gap-2 justify-end pt-2">
                <button type="button" onClick={() => setEditingFirm(false)} className={btnGhost}>
                  Cancel
                </button>
                <button type="button" onClick={saveFirmProfile} disabled={savingFirm} className={btnPrimary}>
                  <Icon name="check" size={16} /> {savingFirm ? "Saving…" : "Save Company Profile"}
                </button>
              </div>
            </div>
          )}
        </section>
      ) : (
        /* ================= REGULAR USER / AGENT VIEW ================= */
        <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7">
          <div className="flex flex-col sm:flex-row gap-6">
            <div className="relative shrink-0 self-start">
              <Avatar tag={initials(profile.display_name)} size={92} src={profile.avatar_url} />
              <label className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-ink text-paper flex items-center justify-center cursor-pointer border-2 border-surface" title="Change photo">
                {uploadingAvatar ? <span className="text-[13px]">{"\u2026"}</span> : <Icon name="camera" size={15} />}
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => { uploadAvatar(e.target.files?.[0]); e.target.value = ""; }}
                />
              </label>
            </div>

            <div className="flex-1 min-w-0">
              {editingName ? (
                <div className="space-y-2">
                  <label htmlFor="displayName" className="text-[12px] text-inksoft block">Display name</label>
                  <input
                    id="displayName"
                    name="displayName"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value.slice(0, 50))}
                    className="w-full max-w-sm h-10 px-3 rounded-[8px] border border-line text-[14px] text-ink bg-paper"
                  />
                  {nameError && <p className="text-[12.5px] text-red-500">{nameError}</p>}
                  <div className="flex gap-2">
                    <button type="button" onClick={saveName} disabled={savingName} className={btnPrimary}>
                      <Icon name="check" size={16} /> {savingName ? "Saving\u2026" : "Save name"}
                    </button>
                    <button type="button" className={btnGhost}
                      onClick={() => { setEditingName(false); setDraftName(profile.display_name || ""); setNameError(""); }}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="font-display font-extrabold text-[28px] text-ink break-words">{profile.display_name}</h1>
                  <VerifiedBadge verified={verified} />
                  <VerificationStatusBadge status={profile.verification_status || "unverified"} />
                  <button type="button" className={btnText}
                    onClick={() => { setDraftName(profile.display_name || ""); setEditingName(true); }}>
                    <Icon name="pencil" size={14} /> Edit name
                  </button>
                  <button type="button" onClick={toggleAvailable} aria-label="Change availability">
                    <Pill tone={profile.available_for_work ? "accent" : "default"}>
                      <IconDot size={10} /> {profile.available_for_work ? "Available for work" : "Not available"}
                    </Pill>
                  </button>
                </div>
              )}
              <p className="text-[13px] text-inksoft mt-1 font-mono">{profile.agent_code}</p>

              <div className="flex flex-wrap items-center gap-8 mt-5">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-paperdim/80 border border-line">
                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <IconStar
                          key={i}
                          size={14}
                          className={i < Math.round(Number(rating) || 5) ? "text-[var(--amber,#D7A354)]" : "text-line"}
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
                    Rating ({profile.rating_count || 0} review{profile.rating_count !== 1 ? "s" : ""})
                  </div>
                </div>
                <div>
                  <div className="text-[20px] font-display font-bold text-ink">{profile.completed_count || 0}</div>
                  <div className="text-[12px] text-inksoft mt-1">Completed projects</div>
                </div>
              </div>

              {/* Skill Scores (Full Variant) directly below rating stats */}
              {skillScores.length > 0 && (
                <div className="border-t border-line mt-6 pt-5 max-w-md">
                  <h3 className="text-[11.5px] uppercase font-mono tracking-wider text-inksoft mb-3">
                    Skill Ratings
                  </h3>
                  <SkillScores scores={skillScores} variant="full" />
                </div>
              )}

              <div className="border-t border-line mt-6 pt-5">
                {editingBio ? (
                  <div id="bio-section" className="space-y-3">
                    <div>
                      <label htmlFor="specialty" className="text-[12px] text-inksoft mb-1 block">Specialty</label>
                      <input id="specialty" name="specialty" value={draftSpecialty} onChange={(e) => setDraftSpecialty(e.target.value.slice(0, 100))}
                        placeholder="e.g. 3D Rendering & Visualization"
                        className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper" />
                    </div>
                    <div>
                      <label htmlFor="bio" className="text-[12px] text-inksoft mb-1 block">Bio</label>
                      <textarea id="bio" name="bio" value={draftBio} onChange={(e) => setDraftBio(e.target.value.slice(0, 600))} rows={4}
                        className="w-full px-3 py-2 rounded-[8px] border border-line text-[13.5px] text-ink resize-none bg-paper" />
                      <p className="text-[11px] text-inksoft mt-1">{draftBio.length}/600</p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={saveBio} className={btnPrimary}><Icon name="check" size={16} /> Save</button>
                      <button type="button" onClick={() => setEditingBio(false)} className={btnGhost}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div id="bio-section">
                    {profile.specialty && <p className="text-[14px] text-accent font-medium mb-1">{profile.specialty}</p>}
                    <p className="text-[14px] text-inksoft leading-relaxed break-words">{profile.bio || "No bio added yet."}</p>
                    <button type="button" className={btnText + " mt-3"}
                      onClick={() => { setDraftBio(profile.bio || ""); setDraftSpecialty(profile.specialty || ""); setEditingBio(true); }}>
                      Edit bio &amp; specialty <Icon name="pencil" size={14} />
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-5">
                {editing ? (
                  <div id="skills-section">
                    <div className="flex flex-wrap gap-2 mb-3">
                      {SKILL_OPTIONS.map((s) => (
                        <button key={s} type="button" onClick={() => toggleSkill(s)}
                          className={`text-[12.5px] px-3 py-1.5 rounded-[8px] border transition-colors ${draftSkills.includes(s) ? "bg-ink text-paper border-ink" : "border-line text-inksoft hover:border-ink hover:text-ink"}`}>
                          {s}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={saveSkills} className={btnPrimary}><Icon name="check" size={16} /> Save skills</button>
                      <button type="button" onClick={() => setEditing(false)} className={btnGhost}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div id="skills-section" className="flex flex-wrap gap-2">
                    {(profile.skills || []).length === 0 && <span className="text-[12.5px] text-inksoft">No skills added yet.</span>}
                    {(profile.skills || []).map((s) => (
                      <span key={s} className="text-[12.5px] text-ink bg-paperdim px-3 py-1.5 rounded-[8px] border border-line">{s}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {!editing && (
              <button type="button" className={btnGhost + " self-start"}
                onClick={() => { setDraftSkills(profile.skills || []); setEditing(true); }}>
                <Icon name="pencil" size={15} /> Edit skills
              </button>
            )}
          </div>
        </section>
      )}

      {/* 4. Coming Soon Cards for Firm Accounts */}
      {isFirm && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="border border-line rounded-[14px] bg-surface p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent">
                <Icon name="bulb" size={17} />
              </div>
              <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-[4px] bg-paperdim border border-line text-inksoft">
                Coming soon
              </span>
            </div>
            <div>
              <h3 className="font-display font-bold text-[17px] text-ink mb-1">
                Talent Search
              </h3>
              <p className="text-[13px] text-inksoft leading-relaxed">
                Directly search and filter architecture graduates, 3D visualizers, CAD draftsmen, and specialist consultants by verified skills.
              </p>
            </div>
          </div>

          <div className="border border-line rounded-[14px] bg-surface p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent">
                <Icon name="star" size={17} />
              </div>
              <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-[4px] bg-paperdim border border-line text-inksoft">
                Coming soon
              </span>
            </div>
            <div>
              <h3 className="font-display font-bold text-[17px] text-ink mb-1">
                Shortlist
              </h3>
              <p className="text-[13px] text-inksoft leading-relaxed">
                Save top candidate profiles, organize specialized design teams, and manage candidate pipelines for your upcoming studio projects.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 5. Portfolio Section (Available for both firms and agents) */}
      <div id="portfolio-section">
        <PortfolioManager
          supabase={supabase}
          userId={user.id}
          ownerName={firm?.company_name || profile.display_name}
          onChange={setPortfolioCount}
        />
      </div>

      {/* 6. Education Section: HIDDEN FOR FIRM ACCOUNTS */}
      {!isFirm && (
        <div id="education-section">
          <EducationManager supabase={supabase} userId={user.id} onChange={setEducationCount} />
        </div>
      )}

      {/* 7. Identity Verification: REQUIRED AND SHOWN FOR ALL ACCOUNTS (INCLUDING FIRMS) */}
      <div id="nid-verification-section">
        <NidVerificationManager
          supabase={supabase}
          user={user}
          profile={profile}
          onProfileChange={setProfile}
        />
      </div>
    </div>
  );
}
