"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SecondaryButton, IconShieldCheck, IconCheck, IconArrowLeft } from "../../components/ui";

const BUCKET = "project-files";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

function safeFileName(name) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export default function VerificationPage() {
  const supabase = createClient();
  const router = useRouter();

  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(true);

  // Form state
  const [nidNumber, setNidNumber] = useState("");
  const [frontFile, setFrontFile] = useState(null);
  const [frontPreview, setFrontPreview] = useState("");
  const [backFile, setBackFile] = useState(null);
  const [backPreview, setBackPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [previewModal, setPreviewModal] = useState(null); // url for image modal

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  useEffect(() => {
    if (user === null) router.push("/login");
    if (!user) return;

    async function loadData() {
      setLoading(true);
      const { data: prof } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      setProfile(prof || null);

      const { data: verif } = await supabase
        .from("profile_verifications")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      setVerification(verif || null);
      if (verif) {
        setNidNumber(verif.nid_number || "");
      }
      setLoading(false);
    }

    loadData();
  }, [user]);

  function handleFilePick(type, e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please upload an image file (JPG, PNG, or WEBP).");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Image size must be less than 8 MB.");
      return;
    }

    setError("");
    const url = URL.createObjectURL(file);
    if (type === "front") {
      setFrontFile(file);
      setFrontPreview(url);
    } else {
      setBackFile(file);
      setBackPreview(url);
    }
  }

  function getPublicImageUrl(path) {
    if (!path) return "";
    if (path.startsWith("http")) return path;
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return data?.publicUrl || "";
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const cleanedNid = nidNumber.trim().replace(/\s+/g, "");
    if (!cleanedNid || cleanedNid.length < 8) {
      setError("Please enter a valid National ID number (at least 8 characters).");
      return;
    }

    // Require both files unless re-submitting and already has paths
    if (!frontFile && !verification?.nid_front_path) {
      setError("Please upload the front photo of your NID card.");
      return;
    }
    if (!backFile && !verification?.nid_back_path) {
      setError("Please upload the back photo of your NID card.");
      return;
    }

    setSubmitting(true);

    try {
      let frontPath = verification?.nid_front_path || "";
      let backPath = verification?.nid_back_path || "";

      // Upload front photo if new file selected
      if (frontFile) {
        const path = `verifications/${user.id}/front-${Date.now()}-${safeFileName(frontFile.name)}`;
        const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(path, frontFile, { upsert: true });
        if (uploadErr) throw new Error("Could not upload front image: " + uploadErr.message);
        frontPath = path;
      }

      // Upload back photo if new file selected
      if (backFile) {
        const path = `verifications/${user.id}/back-${Date.now()}-${safeFileName(backFile.name)}`;
        const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(path, backFile, { upsert: true });
        if (uploadErr) throw new Error("Could not upload back image: " + uploadErr.message);
        backPath = path;
      }

      // Upsert into profile_verifications
      const verifData = {
        user_id: user.id,
        user_email: user.email || "",
        nid_number: cleanedNid,
        nid_front_path: frontPath,
        nid_back_path: backPath,
        status: "pending",
        rejection_reason: null,
        submitted_at: new Date().toISOString(),
      };

      let saveErr = null;
      if (verification?.id) {
        const { error: uErr } = await supabase
          .from("profile_verifications")
          .update(verifData)
          .eq("id", verification.id);
        saveErr = uErr;
      } else {
        const { error: iErr } = await supabase
          .from("profile_verifications")
          .insert(verifData);
        saveErr = iErr;
      }

      if (saveErr) throw new Error("Could not save verification request: " + saveErr.message);

      // Update profiles verification_status to pending
      const { error: pErr } = await supabase
        .from("profiles")
        .update({
          verification_status: "pending",
          verification_rejection_reason: null,
        })
        .eq("id", user.id);

      if (pErr) console.warn("Failed updating profile status directly:", pErr);

      // Send NID submitted emails (user confirmation + admin alert)
      try {
        const userEmail = user?.email || "";
        const displayName = profile?.display_name || "Agent";
        await fetch("/api/email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "nid_submitted",
            payload: {
              to: userEmail,
              userName: displayName,
              nidNumber: cleanedNid,
            },
          }),
        });
      } catch (emailErr) {
        console.warn("Email notification failed:", emailErr);
      }

      // Refresh local state
      setProfile((p) => ({ ...p, verification_status: "pending", verification_rejection_reason: null }));
      setVerification((v) => ({ ...(v || {}), ...verifData }));
      setSubmitting(false);
    } catch (err) {
      console.error(err);
      setError(err.message || "Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  if (loading || user === undefined) {
    return <div className="max-w-2xl mx-auto px-5 py-20 text-center text-inksoft">Loading verification details…</div>;
  }

  const status = profile?.verification_status || verification?.status || "unverified";
  const maskedNid = verification?.nid_number
    ? "*".repeat(Math.max(0, verification.nid_number.length - 4)) + verification.nid_number.slice(-4)
    : "";

  return (
    <div className="max-w-3xl mx-auto px-5 md:px-8 py-10">
      <Link href="/profile" className="inline-flex items-center gap-2 text-[13.5px] text-inksoft hover:text-ink mb-6">
        <IconArrowLeft size={15} /> Back to Profile
      </Link>

      <div className="flex items-center justify-between gap-4 flex-wrap mb-8">
        <div>
          <h1 className="font-display font-extrabold text-[28px] text-ink">NID Profile Verification</h1>
          <p className="text-[14px] text-inksoft mt-1">
            Verify your account with your National ID card to post projects, offer services, and collaborate.
          </p>
        </div>
      </div>

      {/* STATUS: VERIFIED */}
      {status === "verified" && (
        <div className="border border-emerald-500/30 rounded-[8px] bg-emerald-500/5 p-6 md:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-emerald-500/15 flex items-center justify-center text-emerald-600">
              <IconShieldCheck size={28} />
            </div>
            <div>
              <h2 className="font-display font-bold text-[18px] text-ink flex items-center gap-2">
                Your Account is Verified
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500 text-white">Active</span>
              </h2>
              <p className="text-[13px] text-inksoft">
                Verified on {verification?.reviewed_at ? new Date(verification.reviewed_at).toLocaleDateString() : "file"}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-emerald-500/20 text-[13.5px]">
            <div>
              <span className="text-[11px] uppercase tracking-wide text-inksoft block mb-0.5">NID Card Number</span>
              <span className="font-mono font-medium text-ink">{maskedNid || "Verified on record"}</span>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wide text-inksoft block mb-0.5">Account Permissions</span>
              <span className="text-emerald-700 font-medium">All services unlocked (Post & Work)</span>
            </div>
          </div>

          <div className="pt-2 flex gap-3">
            <PrimaryButton onClick={() => router.push("/")}>Browse Open Projects</PrimaryButton>
            <SecondaryButton onClick={() => router.push("/post")}>Post a Project</SecondaryButton>
          </div>
        </div>
      )}

      {/* STATUS: PENDING */}
      {status === "pending" && (
        <div className="border border-amber-500/30 rounded-[8px] bg-amber-500/5 p-6 md:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-full bg-amber-500/15 flex items-center justify-center text-amber-600 shrink-0">
              <span className="w-3 h-3 rounded-full bg-amber-500 animate-pulse"></span>
            </div>
            <div>
              <h2 className="font-display font-bold text-[18px] text-ink">Verification Under Review</h2>
              <p className="text-[13.5px] text-inksoft mt-1 leading-relaxed">
                Thank you! Your National ID card submission has been received. Our admin team will inspect the front and back photos
                and verify your identity shortly.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-[6px] bg-surface border border-line space-y-3">
            <div className="flex justify-between items-center text-[13px]">
              <span className="text-inksoft">Submitted NID Number:</span>
              <span className="font-mono font-bold text-ink">{maskedNid || verification?.nid_number}</span>
            </div>
            <div className="flex justify-between items-center text-[13px]">
              <span className="text-inksoft">Submitted on:</span>
              <span className="text-ink">{verification?.submitted_at ? new Date(verification.submitted_at).toLocaleString() : "Recently"}</span>
            </div>

            {/* Photo previews if available */}
            <div className="pt-3 border-t border-line">
              <span className="text-[11.5px] uppercase tracking-wide text-inksoft block mb-2">Submitted Documents</span>
              <div className="grid grid-cols-2 gap-3">
                {verification?.nid_front_path && (
                  <button
                    type="button"
                    onClick={() => setPreviewModal(getPublicImageUrl(verification.nid_front_path))}
                    className="group border border-line rounded-[4px] p-2 bg-paper text-left hover:border-accent"
                  >
                    <div className="h-24 w-full bg-paperdim rounded overflow-hidden mb-1.5">
                      <img src={getPublicImageUrl(verification.nid_front_path)} alt="Front" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                    </div>
                    <span className="text-[11.5px] font-medium text-accent">Front Side (Click to enlarge)</span>
                  </button>
                )}
                {verification?.nid_back_path && (
                  <button
                    type="button"
                    onClick={() => setPreviewModal(getPublicImageUrl(verification.nid_back_path))}
                    className="group border border-line rounded-[4px] p-2 bg-paper text-left hover:border-accent"
                  >
                    <div className="h-24 w-full bg-paperdim rounded overflow-hidden mb-1.5">
                      <img src={getPublicImageUrl(verification.nid_back_path)} alt="Back" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                    </div>
                    <span className="text-[11.5px] font-medium text-accent">Back Side (Click to enlarge)</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <SecondaryButton onClick={() => router.push("/dashboard")}>Go to Dashboard</SecondaryButton>
          </div>
        </div>
      )}

      {/* STATUS: UNVERIFIED OR REJECTED (SHOW FORM) */}
      {(status === "unverified" || status === "rejected") && (
        <div className="space-y-6">
          {status === "rejected" && (
            <div className="border border-red-500/40 rounded-[8px] bg-red-500/10 p-5 space-y-2 text-red-700">
              <div className="flex items-center gap-2 font-display font-bold text-[15px]">
                <span>✕ Previous Verification Was Declined</span>
              </div>
              <p className="text-[13.5px] leading-relaxed">
                <strong>Reason given by Admin:</strong>{" "}
                {profile?.verification_rejection_reason || verification?.rejection_reason || "Document details or photos were unclear."}
              </p>
              <p className="text-[12.5px] text-red-600/80">
                Please double-check your NID card number and upload clear, readable photos of both sides to re-submit.
              </p>
            </div>
          )}

          <div className="border border-line rounded-[8px] bg-surface p-6 md:p-8 space-y-6">
            <h2 className="font-display font-bold text-[18px] text-ink">Submit NID Card Details</h2>

            {/* Checklist guidance */}
            <div className="border border-line rounded-[6px] bg-paper p-4 text-[13px] text-inksoft space-y-2">
              <span className="font-medium text-ink block">Document Photo Requirements:</span>
              <ul className="space-y-1.5 list-none">
                <li className="flex items-center gap-2">
                  <IconCheck size={14} className="text-emerald-500 shrink-0" />
                  Both Front and Back photos must be clear and readable.
                </li>
                <li className="flex items-center gap-2">
                  <IconCheck size={14} className="text-emerald-500 shrink-0" />
                  All 4 corners of the NID card should be visible.
                </li>
                <li className="flex items-center gap-2">
                  <IconCheck size={14} className="text-emerald-500 shrink-0" />
                  Avoid glares, shadows, or blurry text over the NID number and your name.
                </li>
              </ul>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* NID Card Number */}
              <div>
                <label htmlFor="nidNumber" className="text-[13px] font-medium text-ink block mb-1.5">
                  National ID (NID) Number <span className="text-red-500">*</span>
                </label>
                <input
                  id="nidNumber"
                  type="text"
                  required
                  value={nidNumber}
                  onChange={(e) => setNidNumber(e.target.value)}
                  placeholder="e.g. 1995123456789 or 1234567890"
                  className="w-full h-11 px-4 rounded-[4px] border border-line text-[14px] font-mono text-ink bg-paper focus:border-accent outline-none"
                />
                <span className="text-[11.5px] text-inksoft mt-1 block">
                  Enter your 10-digit Smart NID or 13/17-digit regular NID number.
                </span>
              </div>

              {/* Photos upload: Front & Back */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Front Photo */}
                <div className="space-y-2">
                  <label className="text-[13px] font-medium text-ink block">
                    Front Side Photo <span className="text-red-500">*</span>
                  </label>
                  <div className="border-2 border-dashed border-line rounded-[6px] p-4 text-center hover:border-accent transition-colors bg-paper">
                    {frontPreview || verification?.nid_front_path ? (
                      <div className="space-y-3">
                        <div className="h-36 w-full rounded overflow-hidden bg-black/5 flex items-center justify-center">
                          <img
                            src={frontPreview || getPublicImageUrl(verification?.nid_front_path)}
                            alt="Front preview"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <label className="inline-block text-[12.5px] text-accent hover:underline cursor-pointer">
                          Change Front Photo
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleFilePick("front", e)}
                          />
                        </label>
                      </div>
                    ) : (
                      <label className="cursor-pointer block py-6 space-y-2">
                        <div className="mx-auto w-10 h-10 rounded-full bg-paperdim flex items-center justify-center text-inksoft">
                          📁
                        </div>
                        <span className="text-[13px] text-accent font-medium block">Upload Front Side</span>
                        <span className="text-[11.5px] text-inksoft block">Showing photo & NID number</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleFilePick("front", e)}
                        />
                      </label>
                    )}
                  </div>
                </div>

                {/* Back Photo */}
                <div className="space-y-2">
                  <label className="text-[13px] font-medium text-ink block">
                    Back Side Photo <span className="text-red-500">*</span>
                  </label>
                  <div className="border-2 border-dashed border-line rounded-[6px] p-4 text-center hover:border-accent transition-colors bg-paper">
                    {backPreview || verification?.nid_back_path ? (
                      <div className="space-y-3">
                        <div className="h-36 w-full rounded overflow-hidden bg-black/5 flex items-center justify-center">
                          <img
                            src={backPreview || getPublicImageUrl(verification?.nid_back_path)}
                            alt="Back preview"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <label className="inline-block text-[12.5px] text-accent hover:underline cursor-pointer">
                          Change Back Photo
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleFilePick("back", e)}
                          />
                        </label>
                      </div>
                    ) : (
                      <label className="cursor-pointer block py-6 space-y-2">
                        <div className="mx-auto w-10 h-10 rounded-full bg-paperdim flex items-center justify-center text-inksoft">
                          📁
                        </div>
                        <span className="text-[13px] text-accent font-medium block">Upload Back Side</span>
                        <span className="text-[11.5px] text-inksoft block">Showing barcode & address</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleFilePick("back", e)}
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

              <div className="pt-2 border-t border-line flex items-center justify-between gap-4 flex-wrap">
                <span className="text-[12px] text-inksoft flex items-center gap-1.5">
                  🔒 Encrypted and visible only to authorized administrators.
                </span>
                <PrimaryButton type="submit" disabled={submitting}>
                  {submitting ? "Submitting NID for Review…" : status === "rejected" ? "Re-submit Verification" : "Submit for Verification"}
                </PrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox / image modal */}
      {previewModal && (
        <div
          onClick={() => setPreviewModal(null)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={previewModal} alt="Document Enlarge" className="max-w-full max-h-[85vh] object-contain rounded" />
            <button
              onClick={() => setPreviewModal(null)}
              className="absolute -top-10 right-0 text-white font-bold text-[18px] hover:opacity-75"
            >
              ✕ Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

