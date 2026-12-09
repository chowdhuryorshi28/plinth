"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SecondaryButton, CATEGORIES, IconShieldCheck, IconBriefcase } from "../../components/ui";
import { BD_DISTRICTS } from "../../lib/districts";
import { trackLead } from "../../lib/analytics";

const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const DRAFT_KEY = "plinth-project-draft";

function digitsOnly(value, maxLen) {
  return value.replace(/\D/g, "").slice(0, maxLen);
}

function toIsoDate(ddmmyyyy) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy || "");
  if (!m) return "";
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function fromIsoDate(yyyymmdd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyymmdd || "");
  if (!m) return "";
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function validateDeadline(value) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!m) return "Enter the deadline as DD/MM/YYYY.";
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return "That date doesn't exist.";
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (date < today) return "The deadline can't be in the past.";
  return "";
}

function FieldError({ message }) {
  if (!message) return null;
  return <p className="text-[12px] text-red-500 mt-1.5">{message}</p>;
}

const fieldClass = (err) =>
  `w-full h-11 px-4 rounded-[8px] border text-[14px] text-ink bg-surface focus:outline-none focus:border-accent transition-colors ${err ? "border-red-500" : "border-line"}`;
const areaClass = (err) =>
  `w-full px-4 py-3 rounded-[8px] border text-[14px] text-ink bg-surface resize-none focus:outline-none focus:border-accent transition-colors ${err ? "border-red-500" : "border-line"}`;

const DEFAULT_FORM = {
  title: "", category: "3D Rendering", description: "", tasks: "", software: "",
  location: "", deadline: "", hours: "", budgetMin: "", budgetMax: "", negotiable: "",
};

export default function PostProjectPage() {
  const supabase = createClient();
  const router = useRouter();
  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [postedCount, setPostedCount] = useState(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [images, setImages] = useState([]);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [errors, setErrors] = useState({});
  const [posting, setPosting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);

  // Thread/agent params (for direct order from chat)
  const [targetThreadId, setTargetThreadId] = useState(null);
  const [targetAgentId, setTargetAgentId] = useState(null);
  const [targetAgentName, setTargetAgentName] = useState("");
  const [threadActiveDeal, setThreadActiveDeal] = useState(null);

  // Load query params
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const th = params.get("thread");
    const ag = params.get("agent") || params.get("with");
    const nm = params.get("name") || params.get("agent_name");
    if (th) setTargetThreadId(th);
    if (ag) setTargetAgentId(ag);
    if (nm) { try { setTargetAgentName(decodeURIComponent(nm)); } catch (_) { setTargetAgentName(nm); } }
  }, []);

  // Load draft from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setForm((f) => ({ ...f, ...parsed }));
        setHasDraft(true);
      }
    } catch (_) {}
  }, []);

  // Autosave draft
  useEffect(() => {
    // Don't save empty form
    const hasContent = Object.values(form).some((v) => v && v !== "3D Rendering");
    if (!hasContent) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(form)); } catch (_) {}
  }, [form]);

  // Check active deal in thread
  useEffect(() => {
    if (!targetThreadId) return;
    supabase
      .from("deals")
      .select("id, status, projects(title)")
      .eq("thread_id", targetThreadId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (data && !["completed", "cancelled"].includes(data.status)) {
          setThreadActiveDeal(data);
        }
      });
  }, [targetThreadId]);

  // Auth check
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data.user || null;
      setUser(u);
      if (u) {
        supabase
          .from("profiles")
          .select("verification_status, verification_rejection_reason, account_type")
          .eq("id", u.id)
          .single()
          .then(({ data: p }) => {
            if (p?.account_type === "pending_onboarding") { router.push("/onboarding"); return; }
            setProfile(p || null);
          });
        supabase
          .from("projects")
          .select("id", { count: "exact", head: true })
          .eq("owner_id", u.id)
          .then(({ count }) => setPostedCount(count || 0));
      }
    });
  }, []);

  const update = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((cur) => (cur[key] ? { ...cur, [key]: "" } : cur));
  };

  const processImageFiles = (picked) => {
    const list = Array.from(picked || []);
    if (list.length === 0) return;
    let message = "";
    const valid = [];
    for (const file of list) {
      if (!file.type.startsWith("image/")) { message = "Only image files can be added."; continue; }
      if (file.size > MAX_IMAGE_BYTES) { message = "Each image must be under 8 MB."; continue; }
      valid.push(file);
    }
    const room = MAX_IMAGES - images.length;
    if (valid.length > room) message = "You can add up to " + MAX_IMAGES + " images.";
    const accepted = valid.slice(0, Math.max(room, 0)).map((file) => ({ file, url: URL.createObjectURL(file) }));
    setImages((cur) => [...cur, ...accepted]);
    setErrors((cur) => ({ ...cur, images: message }));
  };

  const addImages = (e) => { processImageFiles(e.target.files); e.target.value = ""; };
  const removeImage = (index) => {
    setImages((cur) => { URL.revokeObjectURL(cur[index].url); return cur.filter((_, i) => i !== index); });
    setErrors((cur) => ({ ...cur, images: "" }));
  };

  const validate = () => {
    const next = {};
    if (!form.title.trim()) next.title = "Add a project title.";
    if (!form.description.trim()) next.description = "Describe what you need.";

    const district = BD_DISTRICTS.find((d) => d.toLowerCase() === form.location.trim().toLowerCase());
    if (!district) next.location = "Choose a district from the list.";

    const deadlineError = validateDeadline(form.deadline);
    if (deadlineError) next.deadline = deadlineError;

    // Budget: required minimal
    const min = Number(form.budgetMin);
    const max = Number(form.budgetMax || form.budgetMin);
    if (!min) next.budgetMin = "Enter your budget.";
    if (form.budgetMin && form.budgetMax && max < min) next.budgetMax = "Max must be ≥ Min.";

    setErrors(next);
    return { ok: Object.keys(next).length === 0, district, min, max: max || min };
  };

  const clearDraft = () => {
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
    setForm(DEFAULT_FORM);
    setHasDraft(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!user || posting) return;
    setSubmitError("");

    if (threadActiveDeal) {
      setSubmitError(`An active project is already in progress for this conversation.`);
      return;
    }

    const { ok, district, min, max } = validate();
    if (!ok) return;

    setPosting(true);
    const requirements = form.tasks ? form.tasks.split(/\n|,/).map((s) => s.trim()).filter(Boolean) : [];
    const software = form.software ? form.software.split(",").map((s) => s.trim()).filter(Boolean) : [];

    const { data, error } = await supabase.from("projects").insert({
      owner_id: user.id,
      title: form.title.trim(),
      category: form.category,
      description: form.description.trim(),
      requirements,
      software,
      location: district || null,
      deadline: form.deadline || null,
      workload: form.hours ? form.hours + " hrs" : null,
      budget: max,
      budget_min: min,
      budget_max: max,
      budget_negotiable: form.negotiable === "negotiable",
      status: targetThreadId ? "direct" : "open",
      ...(targetThreadId ? { is_direct: true } : {}),
    }).select().single();

    if (error) { setPosting(false); setSubmitError(error.message); return; }

    trackLead("project_post", {
      project_id: data.id,
      category: form.category,
      ...(max ? { value: max } : {}),
    });

    // Upload images
    for (let i = 0; i < images.length; i++) {
      const file = images[i].file;
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = data.id + "/" + Date.now() + "-" + i + "-" + safeName;
      const { error: uploadError } = await supabase.storage.from("project-files").upload(path, file);
      if (!uploadError) {
        await supabase.from("project_files").insert({
          project_id: data.id, file_name: file.name, file_path: path,
          file_type: file.type, uploaded_by: user.id,
        });
      }
    }

    // Direct order: link to chat
    if (targetThreadId) {
      try {
        await supabase.from("messages").insert({
          thread_id: targetThreadId, sender_id: user.id, project_id: data.id, content: null,
        });
        await supabase.from("threads").update({ project_id: data.id }).eq("id", targetThreadId);
        if (targetAgentId) {
          await supabase.from("notifications").insert({
            user_id: targetAgentId,
            message: `Project "${data.title}" was created for your conversation!`,
            link: `/messages/${targetThreadId}`,
          });
        }
      } catch (linkErr) { console.error("Direct order link error:", linkErr); }
      setPosting(false);
      try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
      router.push(`/messages/${targetThreadId}`);
      return;
    }

    setPosting(false);
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
    router.push("/projects/" + data.id);
  };

  if (user === undefined) {
    return <div className="max-w-2xl mx-auto px-5 py-16 text-center text-inksoft">Checking your session…</div>;
  }
  if (user === null) {
    return (
      <div className="max-w-md mx-auto px-5 py-16 text-center space-y-4">
        <p className="text-[14.5px] text-inksoft">You need to be logged in to post a project.</p>
        <PrimaryButton onClick={() => router.push("/login")}>Log in</PrimaryButton>
      </div>
    );
  }

  // Verification gate
  if (postedCount !== null && postedCount >= 1 && profile && profile.verification_status !== "verified") {
    const isPending = profile.verification_status === "pending";
    const isRejected = profile.verification_status === "rejected";
    return (
      <div className="max-w-md mx-auto px-5 py-16 text-center space-y-4">
        <div className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center ${isPending ? "bg-amber-500/15 text-amber-600" : isRejected ? "bg-red-500/15 text-red-600" : "bg-accent/15 text-accent"}`}>
          <IconShieldCheck size={30} />
        </div>
        <h2 className="font-display font-extrabold text-[22px] text-ink">
          {isPending ? "Verification Under Review" : "Verification Required"}
        </h2>
        <p className="text-[14px] text-inksoft leading-relaxed">
          {isPending ? "Your ID submission is under review. Once approved, you can post more projects." :
           isRejected ? `Your verification was declined (${profile.verification_rejection_reason || "check details"}). Please re-submit.` :
           "You've used your 1 free post. Verify your ID to post more."}
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <PrimaryButton onClick={() => router.push("/profile#nid-verification-section")}>
            {isPending ? "Check Status" : "Verify ID"}
          </PrimaryButton>
          <SecondaryButton onClick={() => router.push("/")}>Back to Home</SecondaryButton>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-5 md:px-8 py-10">
      {/* Unified Post Type Switcher (hidden in Direct Order mode) */}
      {!targetAgentName && (
        <div className="mb-7 grid grid-cols-2 gap-2 p-1.5 rounded-[12px] border border-line bg-paperdim">
          <div className="text-center py-2.5 px-3 rounded-[9px] bg-ink text-paper shadow-sm">
            <div className="text-[13px] font-semibold">Collab in Projects</div>
            <div className="text-[11px] opacity-75">Post a task or project</div>
          </div>
          <Link
            href="/services/new"
            className="text-center py-2.5 px-3 rounded-[9px] text-inksoft hover:text-ink hover:bg-surface/60 transition-colors"
          >
            <div className="text-[13px] font-semibold">Offer a Gig</div>
            <div className="text-[11px] opacity-75">Showcase what you do</div>
          </Link>
        </div>
      )}

      {/* Header */}
      <div className="mb-7">
        <span className="font-mono text-[11.5px] uppercase tracking-wider text-accent font-semibold block mb-1.5">
          {targetAgentName ? "Direct Order" : "New Project"}
        </span>
        <h1 className="font-display font-extrabold text-[26px] text-ink leading-tight">
          {targetAgentName ? `Create project for ${targetAgentName}` : "Post a project"}
        </h1>
        <p className="text-[14px] text-inksoft mt-1.5">
          {targetAgentName ? `Direct order for your discussion with ${targetAgentName}.` : "Tell architects what you need."}
        </p>
      </div>

      {/* Draft restore banner */}
      {hasDraft && !targetAgentName && (
        <div className="mb-5 p-3.5 rounded-[8px] bg-accent/10 border border-accent/20 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-[13px] text-ink"><strong>Draft restored.</strong> Your previous form was saved.</span>
          <button type="button" onClick={clearDraft} className="text-[12px] text-inksoft hover:text-red-500 transition-colors underline shrink-0">
            Clear draft
          </button>
        </div>
      )}

      {/* Direct order banner */}
      {targetAgentName && (
        <div className="mb-6 p-4 rounded-[12px] bg-accent/10 border border-accent/25 flex items-center justify-between gap-3 flex-wrap shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-accent/20 text-accent flex items-center justify-center shrink-0">
              <IconBriefcase size={18} className="text-accent" />
            </div>
            <div>
              <div className="text-[13.5px] font-semibold text-ink">Direct Order with {targetAgentName}</div>
              <div className="text-[12px] text-inksoft">This project will be linked directly into your chat.</div>
            </div>
          </div>
          {targetThreadId && (
            <button type="button" onClick={() => router.push(`/messages/${targetThreadId}`)} className="text-[12px] text-accent hover:underline font-semibold shrink-0">
              ← Return to conversation
            </button>
          )}
        </div>
      )}

      {/* Active deal warning */}
      {threadActiveDeal && (
        <div className="mb-6 p-4 rounded-[12px] bg-amber-500/10 border border-amber-500/30 text-amber-600 text-[13px] flex items-center justify-between gap-3 flex-wrap">
          <div><strong>Active project:</strong> "{threadActiveDeal.projects?.title || "Active Project"}" is running in this chat.</div>
          <button type="button" onClick={() => router.push(`/messages/${targetThreadId}`)} className="underline font-semibold shrink-0">Return to chat →</button>
        </div>
      )}

      {/* First post notice */}
      {postedCount === 0 && profile && profile.verification_status !== "verified" && (
        <div className="mb-5 p-3.5 rounded-[8px] bg-accent/10 border border-accent/20 text-[12.5px] flex items-center justify-between gap-3 flex-wrap">
          <span><strong>First project free.</strong> Subsequent posts require ID verification.</span>
          <button type="button" onClick={() => router.push("/profile#nid-verification-section")} className="underline text-accent font-semibold shrink-0 hover:opacity-80">
            Verify ID →
          </button>
        </div>
      )}

      <form onSubmit={submit} noValidate className="space-y-5">
        {/* Required section */}
        <div className="border border-line rounded-[14px] bg-surface p-6 md:p-8 space-y-5 shadow-sm">
          <div>
            <label htmlFor="title" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
              Project title <span className="text-red-500">*</span>
            </label>
            <input id="title" value={form.title} onChange={(e) => update("title", e.target.value)}
              placeholder="e.g. Need help with exterior rendering" className={fieldClass(errors.title)} maxLength={100} />
            <FieldError message={errors.title} />
          </div>

          <div>
            <label htmlFor="category" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">Category</label>
            <select id="category" value={form.category} onChange={(e) => update("category", e.target.value)} className={fieldClass(false)}>
              {CATEGORIES.filter((c) => c !== "All").map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="description" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
              Description <span className="text-red-500">*</span>
            </label>
            <textarea id="description" value={form.description} rows={4}
              onChange={(e) => update("description", e.target.value)} placeholder="What do you need? Be specific about deliverables."
              className={areaClass(errors.description)} />
            <FieldError message={errors.description} />
          </div>

          {/* Location & Deadline (primary options with calendar picker) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="location" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
                Location (district) <span className="text-red-500">*</span>
              </label>
              <input id="location" list="bd-districts" autoComplete="off" value={form.location}
                onChange={(e) => update("location", e.target.value)} placeholder="Start typing a district…"
                className={fieldClass(errors.location)} />
              <datalist id="bd-districts">{BD_DISTRICTS.map((d) => <option key={d} value={d} />)}</datalist>
              <FieldError message={errors.location} />
            </div>
            <div>
              <label htmlFor="deadline" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
                Deadline <span className="text-red-500">*</span>
              </label>
              <input id="deadline" type="date" min={todayIso()}
                value={toIsoDate(form.deadline)}
                onChange={(e) => update("deadline", fromIsoDate(e.target.value))}
                className={fieldClass(errors.deadline)} />
              <FieldError message={errors.deadline} />
            </div>
          </div>

          {/* Budget - single field or range */}
          <div>
            <div className="text-[12.5px] font-medium text-inksoft mb-1.5">Budget (৳) <span className="text-red-500">*</span></div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <input id="budgetMin" inputMode="numeric" autoComplete="off" aria-label="Minimum budget"
                  value={form.budgetMin} onChange={(e) => update("budgetMin", digitsOnly(e.target.value, 7))}
                  placeholder="Min, e.g. 2000" className={fieldClass(errors.budgetMin)} />
                <FieldError message={errors.budgetMin} />
              </div>
              <div>
                <input id="budgetMax" inputMode="numeric" autoComplete="off" aria-label="Maximum budget"
                  value={form.budgetMax} onChange={(e) => update("budgetMax", digitsOnly(e.target.value, 7))}
                  placeholder="Max (optional)" className={fieldClass(errors.budgetMax)} />
                <FieldError message={errors.budgetMax} />
              </div>
            </div>
          </div>
        </div>

        {/* More details toggle */}
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="w-full flex items-center justify-between px-5 py-3 rounded-[10px] border border-line bg-surface text-[13.5px] text-inksoft hover:text-ink hover:border-accent/40 transition-all"
        >
          <span>{showDetails ? "Hide extra details" : "Add more details (optional)"}</span>
          <span className={`text-[16px] transition-transform ${showDetails ? "rotate-180" : ""}`}>▾</span>
        </button>

        {showDetails && (
          <div className="border border-line rounded-[14px] bg-surface p-6 md:p-8 space-y-5 shadow-sm">
            <div>
              <label htmlFor="tasks" className="text-[12.5px] text-inksoft mb-1.5 block">Specific tasks (comma or newline separated)</label>
              <textarea id="tasks" value={form.tasks} rows={3} onChange={(e) => update("tasks", e.target.value)} className={areaClass(false)}
                placeholder="e.g. exterior render, floor plan, section drawing" />
            </div>
            <div>
              <label htmlFor="software" className="text-[12.5px] text-inksoft mb-1.5 block">Required software (comma separated)</label>
              <input id="software" value={form.software} onChange={(e) => update("software", e.target.value)}
                placeholder="e.g. SketchUp, D5 Render" className={fieldClass(false)} />
            </div>
            <div>
              <label htmlFor="hours" className="text-[12.5px] text-inksoft mb-1.5 block">Estimated hours</label>
              <input id="hours" inputMode="numeric" value={form.hours}
                onChange={(e) => update("hours", digitsOnly(e.target.value, 4))}
                placeholder="e.g. 6" className={fieldClass(false)} />
            </div>
            <div>
              <label htmlFor="negotiable" className="text-[12.5px] text-inksoft mb-1.5 block">Budget negotiable?</label>
              <select id="negotiable" value={form.negotiable} onChange={(e) => update("negotiable", e.target.value)} className={fieldClass(false)}>
                <option value="">Select…</option>
                <option value="negotiable">Negotiable</option>
                <option value="non-negotiable">Non-negotiable</option>
              </select>
            </div>
          </div>
        )}

        {/* Images */}
        <div className="border border-line rounded-[14px] bg-surface p-6 shadow-sm">
          <div className="text-[13px] font-medium text-ink mb-1.5">Project images (up to {MAX_IMAGES}) — optional</div>
          <div className="grid grid-cols-3 gap-3">
            {images.map((img, i) => (
              <div key={img.url} className="relative aspect-[4/3] rounded-[6px] overflow-hidden border border-line">
                <img src={img.url} alt={"Project image " + (i + 1)} className="w-full h-full object-cover" />
                <button type="button" onClick={() => removeImage(i)} aria-label={"Remove image " + (i + 1)}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white text-[12px] flex items-center justify-center">✕</button>
              </div>
            ))}
            {images.length < MAX_IMAGES && (
              <label htmlFor="project-images"
                onDragOver={(e) => { e.preventDefault(); setIsDraggingImage(true); }}
                onDragEnter={(e) => { e.preventDefault(); setIsDraggingImage(true); }}
                onDragLeave={() => setIsDraggingImage(false)}
                onDrop={(e) => { e.preventDefault(); setIsDraggingImage(false); if (e.dataTransfer.files?.length) processImageFiles(e.dataTransfer.files); }}
                className={`aspect-[4/3] rounded-[6px] border-2 border-dashed flex flex-col items-center justify-center text-[12px] cursor-pointer transition-all ${isDraggingImage ? "border-accent bg-accent/15 text-accent" : "border-line text-inksoft hover:border-accent hover:text-ink"}`}
              >
                <span className="text-[20px] leading-none">+</span>
                <span className="mt-1">{isDraggingImage ? "Drop image" : "Add / drop"}</span>
              </label>
            )}
          </div>
          <input id="project-images" type="file" accept="image/*" multiple className="hidden" onChange={addImages} />
          <FieldError message={errors.images} />
        </div>

        {submitError && <p className="text-[13px] text-red-500">{submitError}</p>}

        <PrimaryButton type="submit" disabled={posting || !!threadActiveDeal} className="w-full">
          {posting ? "Posting…" : targetAgentName ? `Create Project for ${targetAgentName}` : "Post Project"}
        </PrimaryButton>
      </form>
    </div>
  );
}
