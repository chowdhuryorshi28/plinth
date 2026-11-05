"use client";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { Avatar, Pill, initials, IconArrowLeft, IconCheck, StatusBadge, IconShieldCheck, VerifiedBadge } from "../../../components/ui";
import { startOrOpenThread } from "../../../lib/chat";
import { budgetLabel, negotiableLabel } from "../../../lib/format";
import ReportButton from "../../../components/ReportButton";

export default function ProjectDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const supabase = createClient();
  const [p, setP] = useState(undefined);
   const [files, setFiles] = useState([]);
  const [viewerId, setViewerId] = useState(undefined);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setViewerId(data?.user?.id || null));
  }, []);

  useEffect(() => {
    let cancelled = false;
    supabase.from("projects").select("*, profiles!projects_owner_id_fkey(display_name, agent_code, avatar_url, verification_status)")
      .eq("id", id).single()
      .then(({ data }) => { if (!cancelled) setP(data || null); });
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => {
    supabase.from("project_files").select("*").eq("project_id", id)
      .order("created_at", { ascending: true })
      .then(({ data }) => setFiles(data || []));
  }, [id]);

  if (p === undefined) return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">Loading…</div>;
  if (p === null) return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">Project not found.</div>;
  if (viewerId === undefined) return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">Loading&hellip;</div>;
  if (p.hidden && viewerId !== p.owner_id) {
    return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">This project is not available.</div>;
  }

  const ownerName = p.profiles?.display_name || "Agent";
  const imageFiles = files.filter((f) => f.file_type?.startsWith("image/"));
  const otherFiles = files.filter((f) => !f.file_type?.startsWith("image/"));
  const negotiable = negotiableLabel(p);

  return (
    <div className="max-w-5xl mx-auto px-5 md:px-8 py-10">
      {p.hidden && (
        <div className="border border-red-500 rounded-[6px] px-4 py-3 mb-6 text-[13.5px] text-ink">
          {p.hidden_kind === "suspension"
            ? "This project is hidden from other people while your account is suspended."
            : "This project was removed from public view by Plinth" + (p.hidden_reason ? ": " + p.hidden_reason : ".")}
        </div>
      )}
      <button onClick={() => router.push("/")} className="inline-flex items-center gap-2 text-[13.5px] text-inksoft hover:text-ink mb-8">
        <IconArrowLeft size={15} /> Back to projects
      </button>

      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <Pill>{p.category}</Pill>
        <StatusBadge status={p.status} />
      </div>
      <h1 className="font-display font-extrabold text-[28px] md:text-[34px] text-ink leading-tight max-w-2xl text-balance break-words">{p.title}</h1>
      <div className="flex items-center gap-3 mt-4 mb-10">
        <Avatar tag={initials(ownerName)} size={30} src={p.profiles?.avatar_url} />
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[13.5px] text-ink font-medium">Posted by {ownerName}</span>
            {p.profiles?.verification_status === "verified" && <VerifiedBadge />}
          </div>
          <div className="text-[12px] text-inksoft">{new Date(p.created_at).toLocaleString()}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-10 min-w-0">
          {imageFiles.length > 0 && (
            <ProjectGallery images={imageFiles} title={p.title} supabase={supabase} />
          )}

          <div>
            <h2 className="font-display font-bold text-[15px] text-ink mb-3">Project description</h2>
            <p className="text-[14.5px] text-inksoft leading-relaxed break-words">{p.description}</p>
          </div>
          {p.requirements?.length > 0 && (
            <div>
              <h2 className="font-display font-bold text-[15px] text-ink mb-3">Requirements</h2>
              <ul className="space-y-2.5">
                {p.requirements.map((r) => (
                  <li key={r} className="flex items-start gap-2.5 text-[14px] text-ink">
                    <IconCheck size={14} className="mt-1 text-accent shrink-0" />{r}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {otherFiles.length > 0 && (
            <div>
              <h2 className="font-display font-bold text-[15px] text-ink mb-3">Project files</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {otherFiles.map((f) => {
                  const { data } = supabase.storage.from("project-files").getPublicUrl(f.file_path);
                  return (
                    <a
                      key={f.id}
                      href={data.publicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tick card-lift border border-line rounded-[6px] bg-surface overflow-hidden flex flex-col items-center justify-center text-center h-28"
                    >
                      <span className="text-[20px]" aria-hidden="true">📄</span>
                      <span className="text-[12px] text-inksoft truncate w-full px-1 mt-2">{f.file_name}</span>
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="border border-line rounded-[6px] bg-surface p-5 space-y-5">
            {p.location && (
              <>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-inksoft mb-1">Location</div>
                  <div className="text-[15px] text-ink">{p.location}</div>
                </div>
                <div className="h-px bg-line"></div>
              </>
            )}
            <div>
              <div className="text-[10.5px] uppercase tracking-wide text-inksoft mb-1">Deadline</div>
              <div className="text-[15px] font-mono text-ink">{p.deadline}</div>
            </div>
            <div className="h-px bg-line"></div>
            <div>
              <div className="text-[10.5px] uppercase tracking-wide text-inksoft mb-1">Estimated work</div>
              <div className="text-[15px] font-mono text-ink">{p.workload}</div>
            </div>
            <div className="h-px bg-line"></div>
            <div>
              <div className="text-[10.5px] uppercase tracking-wide text-inksoft mb-1">Budget</div>
              <div className="text-[22px] font-mono font-bold text-accent break-words">{budgetLabel(p)}</div>
              {negotiable && (
                <span className="inline-block mt-2 text-[11px] font-medium px-2 py-0.5 rounded-full border border-line text-inksoft">
                  {negotiable}
                </span>
              )}
            </div>
            {p.software?.length > 0 && (
              <>
                <div className="h-px bg-line"></div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-inksoft mb-2">Required skills</div>
                  <div className="flex flex-wrap gap-1.5">
                    {p.software.map((s) => <span key={s} className="text-[11.5px] text-ink bg-paperdim px-2 py-1 rounded-[3px] border border-line">{s}</span>)}
                  </div>
                </div>
              </>
            )}
          </div>

          <MessageButtons project={p} ownerName={ownerName} router={router} supabase={supabase} />
          <OffersList project={p} router={router} supabase={supabase} />
         <DeleteButton project={p} router={router} supabase={supabase} />
          <ReportButton type="project" targetId={p.id} supabase={supabase} viewerId={viewerId} ownerId={p.owner_id} />
        </aside>
      </div>
    </div>
  );
}

function ProjectGallery({ images, title, supabase }) {
  const scrollRef = useRef(null);
  const [index, setIndex] = useState(0);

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
    <div role="group" aria-label="Project images" className="relative rounded-[8px] overflow-hidden border border-line bg-paperdim">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="no-scrollbar flex overflow-x-auto snap-x snap-mandatory"
      >
        {slides.map((s, i) => (
          <div key={s.id} className="snap-center shrink-0 w-full aspect-[4/3]">
            <img
              src={s.url}
              alt={title + " image " + (i + 1)}
              className="w-full h-full object-cover"
              draggable={false}
            />
          </div>
        ))}
      </div>

      {slides.length > 1 && (
        <>
          {index > 0 && (
            <button
              type="button"
              onClick={() => goTo(index - 1)}
              aria-label="Previous image"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white text-[20px] leading-none items-center justify-center hover:bg-black/80"
            >
              ‹
            </button>
          )}
          {index < last && (
            <button
              type="button"
              onClick={() => goTo(index + 1)}
              aria-label="Next image"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white text-[20px] leading-none items-center justify-center hover:bg-black/80"
            >
              ›
            </button>
          )}
          <div className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-black/60 text-white text-[11px] font-mono">
            {index + 1} / {slides.length}
          </div>
          <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => goTo(i)}
                aria-label={"Go to image " + (i + 1)}
                className={`h-1.5 rounded-full transition-all ${i === index ? "w-5 bg-white" : "w-1.5 bg-white/50"}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function MessageButtons({ project, ownerName, router, supabase }) {
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  if (user === undefined) return null;
  if (!user) {
    return (
      <div className="border border-line rounded-[6px] bg-surface p-5 text-[13.5px] text-inksoft">
        Log in to message about this project.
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
      <button onClick={goToThread} className="btn-press w-full bg-ink text-paper hover:bg-accent font-medium text-[14px] px-5 py-2.5 rounded-[4px]">
        View Messages
      </button>
    );
  }

  return (
    <div className="space-y-2.5">
      <OfferForm project={project} user={user} supabase={supabase} />
    </div>
  );
}

function OfferForm({ project, user, supabase }) {
  const router = useRouter();
  const [existingOffer, setExistingOffer] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState("");
  const [pitch, setPitch] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    supabase.from("offers").select("*").eq("project_id", project.id).eq("agent_id", user.id).maybeSingle()
      .then(({ data }) => setExistingOffer(data || null));
    supabase.from("profiles").select("verification_status, verification_rejection_reason").eq("id", user.id).single()
      .then(({ data }) => setProfile(data || null));
  }, []);

  async function submitOffer(e) {
    e.preventDefault();
    const amt = parseInt(amount, 10);
    const d = parseInt(days, 10);
    if (!amt || amt <= 0 || !d || d <= 0) return;
    setSubmitting(true);
    const { data, error } = await supabase.from("offers").insert({
      project_id: project.id,
      agent_id: user.id,
      amount: amt,
      delivery_days: d,
      pitch: pitch.trim(),
    }).select().single();
    if (!error) {
      setExistingOffer(data);
      setShowForm(false);
    }
    setSubmitting(false);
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

  if (existingOffer) {
    const statusLabel = {
      pending: "Offer sent — waiting for a response",
      shortlisted: "You've been shortlisted!",
      declined: "This offer wasn't selected",
      accepted: "Your offer was accepted 🎉",
    }[existingOffer.status];

    return (
      <div className="border border-line rounded-[4px] px-4 py-3 text-[13px] text-ink bg-paperdim space-y-2">
        <div>{statusLabel} — ৳{existingOffer.amount}, {existingOffer.delivery_days} day{existingOffer.delivery_days > 1 ? "s" : ""}</div>
        {(existingOffer.status === "shortlisted" || existingOffer.status === "accepted") && (
          <button onClick={goToChat} className="btn-press w-full bg-ink text-paper hover:bg-accent font-medium text-[13px] px-4 py-2 rounded-[4px]">
            💬 Go to chat
          </button>
        )}
      </div>
    );
  }

  if (project.status && project.status !== "open") {
    return (
      <div className="border border-line rounded-[4px] px-4 py-3 text-[13px] text-inksoft bg-paperdim">
        This project is no longer taking offers.
      </div>
    );
  }

  if (profile && profile.verification_status !== "verified") {
    const isPending = profile.verification_status === "pending";
    const isRejected = profile.verification_status === "rejected";
    return (
      <div className="border border-line rounded-[6px] bg-surface p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-ink font-medium text-[13.5px]">
          <IconShieldCheck size={18} className={isPending ? "text-amber-500" : isRejected ? "text-red-500" : "text-accent"} />
          <span>{isPending ? "Verification Under Review" : "NID Verification Required"}</span>
        </div>
        <p className="text-[12.5px] text-inksoft leading-relaxed">
          {isPending
            ? "Your NID verification is currently being reviewed by admin. You can submit offers as soon as it is approved."
            : isRejected
            ? `Your NID submission was declined (${profile.verification_rejection_reason || "Check details"}). Please re-submit to work on projects.`
            : "You must verify your identity with your National ID (NID) card before offering your services or taking on projects."}
        </p>
        <button
          type="button"
          onClick={() => router.push("/verify")}
          className="btn-press w-full bg-ink text-paper hover:bg-accent font-medium text-[13px] px-4 py-2 rounded-[4px]"
        >
          {isPending ? "Check Verification Status" : "Verify with NID →"}
        </button>
      </div>
    );
  }

  if (!showForm) {
    return (
      <button onClick={() => setShowForm(true)} className="btn-press w-full border border-line text-ink hover:border-accent font-medium text-[14px] px-5 py-2.5 rounded-[4px]">
        Make an Offer
      </button>
    );
  }

  return (
    <form onSubmit={submitOffer} className="border border-line rounded-[6px] bg-surface p-4 space-y-3">
      <div>
        <label className="text-[12px] text-inksoft mb-1 block">Your price (৳)</label>
        <input required type="number" name="offerAmount" value={amount} onChange={(e) => setAmount(e.target.value)}
          className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink" />
      </div>
      <div>
        <label className="text-[12px] text-inksoft mb-1 block">Delivery time (days)</label>
        <input required type="number" name="offerDeliveryDays" value={days} onChange={(e) => setDays(e.target.value)}
          className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink" />
      </div>
      <div>
        <label className="text-[12px] text-inksoft mb-1 block">Short pitch</label>
        <textarea name="offerPitch" value={pitch} onChange={(e) => setPitch(e.target.value)} rows={2} placeholder="Why you're a good fit…"
          className="w-full px-3 py-2 rounded-[4px] border border-line text-[13.5px] text-ink resize-none" />
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={submitting} className="btn-press flex-1 bg-ink text-paper hover:bg-accent font-medium text-[13.5px] px-4 py-2.5 rounded-[4px] disabled:opacity-50">
          {submitting ? "Sending…" : "Send Offer"}
        </button>
        <button type="button" onClick={() => setShowForm(false)} className="btn-press border border-line text-ink text-[13.5px] px-4 py-2.5 rounded-[4px]">
          Cancel
        </button>
      </div>
    </form>
  );
}

function DeleteButton({ project, router, supabase }) {
  const [user, setUser] = useState(undefined);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  if (!user || user.id !== project.owner_id) return null;

  async function handleDelete() {
    setDeleting(true);
    await supabase.from("projects").delete().eq("id", project.id);
    router.push("/dashboard");
  }

  if (confirming) {
    return (
      <div className="border border-red-300 rounded-[6px] bg-red-50 p-4 text-center">
        <p className="text-[13px] text-red-700 mb-3">Delete this project? This can't be undone.</p>
        <div className="flex gap-2 justify-center">
          <button onClick={handleDelete} disabled={deleting}
            className="btn-press bg-red-600 text-white text-[13px] font-medium px-4 py-2 rounded-[4px] disabled:opacity-50">
            {deleting ? "Deleting…" : "Yes, delete"}
          </button>
          <button onClick={() => setConfirming(false)}
            className="btn-press bg-emerald-600 text-white text-[13px] font-medium px-4 py-2 rounded-[4px] hover:bg-emerald-700">
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <button onClick={() => setConfirming(true)} className="w-full text-[12.5px] text-inksoft hover:text-red-600 underline">
      Delete this project
    </button>
  );
}

function OffersList({ project, router, supabase }) {
  const [user, setUser] = useState(undefined);
  const [offers, setOffers] = useState([]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  useEffect(() => {
    if (!user || user.id !== project.owner_id) return;
    supabase
      .from("offers")
      .select("*, profiles(display_name, avatar_url, rating_sum, rating_count, specialty)")
      .eq("project_id", project.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => setOffers(data || []));
  }, [user]);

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
    <div className="border border-line rounded-[6px] bg-surface p-4 space-y-3">
      <h3 className="font-display font-bold text-[14px] text-ink">Offers ({offers.length})</h3>
      {offers.map((o) => {
        const rating = o.profiles?.rating_count ? (o.profiles.rating_sum / o.profiles.rating_count).toFixed(1) : null;
        return (
          <div key={o.id} className="border border-line rounded-[4px] p-3 space-y-2">
            <div className="flex items-center gap-2">
              <Avatar tag={initials(o.profiles?.display_name || "Agent")} size={26} src={o.profiles?.avatar_url} />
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

            {o.status === "pending" && (
              <div className="flex gap-2 pt-1">
                <button onClick={() => { updateStatus(o.id, "shortlisted"); startChat(o.agent_id); }}
                  className="btn-press flex-1 bg-ink text-paper text-[12.5px] font-medium px-3 py-1.5 rounded-[4px] hover:bg-accent">
                  Shortlist &amp; Chat
                </button>
                <button onClick={() => updateStatus(o.id, "declined")}
                  className="btn-press border border-line text-inksoft text-[12.5px] px-3 py-1.5 rounded-[4px] hover:text-ink">
                  Decline
                </button>
              </div>
            )}
            {o.status === "shortlisted" && (
              <button onClick={() => startChat(o.agent_id)}
                className="btn-press w-full bg-ink text-paper text-[12.5px] font-medium px-3 py-1.5 rounded-[4px] hover:bg-accent">
                <span aria-hidden="true">💬</span> Open Chat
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