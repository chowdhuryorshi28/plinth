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
import { Icon, btnGhost, btnPrimary, btnText } from "../../components/ProfileIcons";

const BUCKET = "project-files";
const MAX_MB = 5;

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

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user || null));
  }, []);

  useEffect(() => {
    if (user === null) router.push("/login");
    if (!user) return;
    supabase.from("profiles").select("*").eq("id", user.id).single().then(({ data }) => {
      setProfile(data);
      setDraftSkills(data?.skills || []);
      setDraftBio(data?.bio || "");
      setDraftSpecialty(data?.specialty || "");
      setDraftName(data?.display_name || "");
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

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8 space-y-6">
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

            <div className="flex flex-wrap gap-10 mt-5">
              <div>
                <div className="flex items-center gap-1.5 text-[20px] font-display font-bold text-ink"><IconStar size={16} className="text-accent" />{rating}</div>
                <div className="text-[12px] text-inksoft mt-0.5">Rating</div>
              </div>
              <div>
                <div className="text-[20px] font-display font-bold text-ink">{profile.completed_count}</div>
                <div className="text-[12px] text-inksoft mt-0.5">Completed projects</div>
              </div>
            </div>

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

      <div id="portfolio-section">
        <PortfolioManager
          supabase={supabase}
          userId={user.id}
          ownerName={profile.display_name}
          onChange={setPortfolioCount}
        />
      </div>

      <div id="education-section">
        <EducationManager supabase={supabase} userId={user.id} onChange={setEducationCount} />
      </div>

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