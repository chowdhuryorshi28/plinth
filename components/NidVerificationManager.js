"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";
import {
  IconShieldCheck,
  VerificationStatusBadge,
  VerifiedBadge,
} from "./ui";
import { Icon, btnPrimary, btnGhost } from "./ProfileIcons";
import { notifyAdmins } from "../lib/notifications";

const BUCKET = "project-files";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

function safeFileName(name) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export default function NidVerificationManager({
  supabase: supabaseProp,
  user,
  profile,
  onProfileChange,
}) {
  const supabase = supabaseProp || createClient();

  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);

  // Form states
  const [cardType, setCardType] = useState("nid"); // "nid" | "student_id"
  const [isEditing, setIsEditing] = useState(false);
  const [cardFile, setCardFile] = useState(null);
  const [cardPreview, setCardPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successNotice, setSuccessNotice] = useState("");
  const [zoomModal, setZoomModal] = useState(null); // { url, label }

  const fileInputRef = useRef(null);

  // Resolve current verification status: check profile first, then record
  const currentStatus =
    (profile?.verification_status === "verified" || record?.status === "verified")
      ? "verified"
      : (record?.status || profile?.verification_status || "unverified");
  const rejectionReason =
    profile?.verification_rejection_reason || record?.rejection_reason || "";

  function getImageUrl(path) {
    if (!path) return "";
    if (path.startsWith("http")) return path;
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return data?.publicUrl || "";
  }

  // Load existing verification record from database
  async function loadRecord() {
    if (!user?.id) return;
    setLoading(true);
    setTableMissing(false);

    try {
      const { data, error } = await supabase
        .from("profile_verifications")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        if (
          error.message?.includes("schema cache") ||
          error.message?.includes("does not exist")
        ) {
          setTableMissing(true);
        } else {
          console.warn("Could not load verification record:", error);
        }
      } else if (data) {
        setRecord(data);
        const imgPath = data.nid_front_path || data.nid_back_path;
        if (imgPath) {
          setCardPreview(getImageUrl(imgPath));
        }
        if (data.status === "verified" && profile?.verification_status !== "verified") {
          await supabase.from("profiles").update({ verification_status: "verified", verified_at: new Date().toISOString() }).eq("id", user.id);
          if (onProfileChange) {
            onProfileChange((p) => (p ? { ...p, verification_status: "verified" } : p));
          }
        } else if (profile?.verification_status === "verified" && data.status !== "verified") {
          await supabase.from("profile_verifications").update({ status: "verified", reviewed_at: new Date().toISOString() }).eq("id", data.id);
          setRecord((r) => (r ? { ...r, status: "verified" } : r));
        }
      } else if (!data && profile?.verification_status === "pending") {
        // Reset erroneous pending state if no verification record was ever submitted
        await supabase.from("profiles").update({ verification_status: "unverified" }).eq("id", user.id);
        if (onProfileChange) {
          onProfileChange((p) => (p ? { ...p, verification_status: "unverified" } : p));
        }
      }
    } catch (err) {
      console.warn("Verification load exception:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRecord();
  }, [user?.id]);

  function handleFilePick(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file (JPG, PNG, or WEBP).");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Image size must be under 8 MB.");
      return;
    }

    setError("");
    const url = URL.createObjectURL(file);
    setCardFile(file);
    setCardPreview(url);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccessNotice("");

    // Require image unless re-submitting and already has a path
    const hasCard = cardFile || record?.nid_front_path || record?.nid_back_path;
    if (!hasCard) {
      setError("Please upload a photo of your National ID or Student ID card.");
      return;
    }

    setSubmitting(true);

    try {
      let cardPath = record?.nid_front_path || record?.nid_back_path || "";

      // Upload file to Supabase storage
      if (cardFile) {
        const path = `verifications/${user.id}/id-${cardType}-${Date.now()}-${safeFileName(cardFile.name)}`;
        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(path, cardFile, { upsert: true });
        if (upErr) throw new Error("Could not upload card photo: " + upErr.message);
        cardPath = path;
      }

      // Upsert record into profile_verifications
      // Providing cardPath for both front and back ensures backward compatibility
      // with databases where nid_back_path or nid_number was previously NOT NULL.
      const verifData = {
        user_id: user.id,
        user_email: user.email || "",
        nid_number: cardType === "student_id" ? "STUDENT-ID" : "NID-CARD",
        nid_front_path: cardPath,
        nid_back_path: cardPath,
        status: "pending",
        rejection_reason: null,
        submitted_at: new Date().toISOString(),
      };

      let saveErr = null;
      if (record?.id) {
        const { error: uErr } = await supabase
          .from("profile_verifications")
          .update(verifData)
          .eq("id", record.id);
        saveErr = uErr;
      } else {
        const { error: iErr } = await supabase
          .from("profile_verifications")
          .insert(verifData);
        saveErr = iErr;
      }

      if (saveErr) {
        if (
          saveErr.message?.includes("schema cache") ||
          saveErr.message?.includes("does not exist")
        ) {
          setTableMissing(true);
          throw new Error(
            "The 'profile_verifications' table does not exist in your database yet. Please run 'supabase/verifications.sql' in your Supabase SQL Editor."
          );
        }
        throw new Error("Could not save verification request: " + saveErr.message);
      }

      // Update profiles table to 'pending'
      const { error: pErr } = await supabase
        .from("profiles")
        .update({
          verification_status: "pending",
          verification_rejection_reason: null,
        })
        .eq("id", user.id);

      if (pErr) console.warn("Failed updating profile status directly:", pErr);

      // Notify parent component to update profile state immediately (+20% profile completeness!)
      if (onProfileChange) {
        onProfileChange((prev) => ({
          ...prev,
          verification_status: "pending",
          verification_rejection_reason: null,
          has_id_card: true,
        }));
      }

      // In-app notification for administrators
      try {
        await notifyAdmins(supabase, {
          message: `🪪 Action required: New ${cardType === "student_id" ? "Student ID" : "National ID"} submitted by ${profile?.display_name || user.email || "Agent"} for verification.`,
          link: "/admin/verifications",
        });
      } catch (adminNotifErr) {
        console.warn("notifyAdmins error:", adminNotifErr);
      }

      // Send email notification (non-blocking)
      try {
        await fetch("/api/email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "nid_submitted",
            payload: {
              to: user.email || "",
              userName: profile?.display_name || "Agent",
              nidNumber: cardType === "student_id" ? "Student ID" : "National ID",
            },
          }),
        });
      } catch (emailErr) {
        console.warn("Email alert skipped or failed:", emailErr);
      }

      setSuccessNotice("Identity card submitted successfully! Our team is reviewing it.");
      setIsEditing(false);
      setCardFile(null);
      await loadRecord();
    } catch (err) {
      setError(err.message || "An error occurred while submitting your ID card.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-[10px] border border-line bg-paperdim flex items-center justify-center text-accent shrink-0">
            <IconShieldCheck size={20} />
          </span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display font-bold text-[18px] text-ink">
                Identity Verification
              </h2>
              <VerificationStatusBadge status={currentStatus} />
            </div>
            <p className="text-[13px] text-inksoft mt-0.5">
              Submit a photo of your National ID or Student ID to verify your profile with a tick mark.
            </p>
          </div>
        </div>

        {/* Action Button: Edit / Re-submit toggle */}
        {currentStatus !== "unverified" && !isEditing && (
          <button
            type="button"
            onClick={() => {
              setIsEditing(true);
              setError("");
              setSuccessNotice("");
            }}
            className={btnGhost + " shrink-0 self-start sm:self-center"}
          >
            <Icon name="pencil" size={14} />
            {currentStatus === "rejected"
              ? "Re-submit ID"
              : currentStatus === "verified"
              ? "Update ID Card"
              : "Change Card"}
          </button>
        )}
      </div>

      {/* Success Notice */}
      {successNotice && (
        <div className="p-4 rounded-[10px] bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 text-[13.5px] flex items-center gap-2.5">
          <Icon name="check" size={16} className="shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Database table warning if needed */}
      {tableMissing && (
        <div className="p-4 rounded-[10px] bg-amber-500/10 border border-amber-500/30 text-amber-800 text-[13px] space-y-2">
          <div className="font-semibold flex items-center gap-2">
            <span>Database Table Setup Needed</span>
          </div>
          <p>
            Please execute the SQL script in <code className="bg-amber-500/20 px-1 py-0.5 rounded font-mono">supabase/verifications.sql</code> in your{" "}
            <strong>Supabase Dashboard ➔ SQL Editor</strong> to enable identity storage.
          </p>
        </div>
      )}

      {/* 1. VERIFIED STATE DISPLAY */}
      {currentStatus === "verified" && !isEditing && (
        <div className="border border-emerald-500/20 rounded-[12px] bg-emerald-500/5 p-5 md:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
                <IconShieldCheck size={22} />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display font-bold text-[16px] text-ink">
                    Verified Profile
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-emerald-600 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                    Verified Account
                  </span>
                </div>
                <p className="text-[13px] text-inksoft mt-0.5">
                  Your identity card (National ID / Student ID) has been approved. You have full unlimited access to post projects and accept client orders.
                </p>
              </div>
            </div>
          </div>

          {/* Thumbnail of verified card */}
          {cardPreview && (
            <div className="pt-3 border-t border-emerald-500/15 flex items-center justify-between flex-wrap gap-3">
              <div>
                <div className="text-[12px] text-inksoft font-medium">Submitted ID Document:</div>
                <button
                  type="button"
                  onClick={() => setZoomModal({ url: cardPreview, label: "Verified ID Document" })}
                  className="mt-1.5 relative group border border-line rounded-[8px] overflow-hidden w-36 h-22 bg-paperdim hover:border-emerald-500 transition-colors block"
                >
                  <img
                    src={cardPreview}
                    alt="Verified ID"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-ink/75 text-paper text-[10px] font-medium flex items-center gap-1">
                    <Icon name="eye" size={10} /> View
                  </span>
                </button>
              </div>
              <div className="text-[12px] text-emerald-600 font-medium flex items-center gap-1.5 bg-emerald-500/10 px-3 py-1.5 rounded-[6px]">
                <Icon name="check" size={14} /> Full Marketplace Clearance Granted
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. PENDING REVIEW DISPLAY */}
      {currentStatus === "pending" && !isEditing && (
        <div className="border border-amber-500/25 rounded-[12px] bg-amber-500/5 p-5 md:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display font-bold text-[16px] text-amber-900">
                    ID Document Under Review
                  </h3>
                </div>
                <p className="text-[13px] text-inksoft mt-1 leading-relaxed">
                  Your National ID / Student ID card photo is currently being reviewed by admin.
                  You will receive a confirmation email once approved and your verified tick mark is activated.
                </p>
              </div>
            </div>
          </div>

          {/* Card photo thumbnail */}
          {cardPreview && (
            <div className="pt-3 border-t border-amber-500/15">
              <div className="text-[12px] text-inksoft mb-2 font-medium">Submitted Card Photo:</div>
              <button
                type="button"
                onClick={() => setZoomModal({ url: cardPreview, label: "Submitted ID Card" })}
                className="relative group border border-line rounded-[8px] overflow-hidden w-36 h-22 bg-paperdim hover:border-accent transition-colors block"
              >
                <img
                  src={cardPreview}
                  alt="Submitted Card"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
                <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-ink/75 text-paper text-[10px] font-medium flex items-center gap-1">
                  <Icon name="eye" size={10} /> View
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. REJECTED STATE DISPLAY */}
      {currentStatus === "rejected" && (
        <div className="border border-red-500/25 rounded-[12px] bg-red-500/5 p-4 md:p-5 space-y-2">
          <div className="flex items-center gap-2 text-red-600 font-semibold text-[14px]">
            <span className="w-5 h-5 rounded-full bg-red-500/15 flex items-center justify-center shrink-0">
              &times;
            </span>
            <span>Verification Declined</span>
          </div>
          <p className="text-[13px] text-inksoft leading-relaxed">
            Reason: <strong className="text-red-700">{rejectionReason || "Photo was blurry or unreadable."}</strong>
          </p>
          <p className="text-[12.5px] text-inksoft">
            Please upload a clear, legible photo of your National ID or Student ID card below to re-submit.
          </p>
        </div>
      )}

      {/* 4. SUBMISSION / EDIT FORM */}
      {(currentStatus === "unverified" || isEditing || currentStatus === "rejected") && (
        <form onSubmit={handleSubmit} className="space-y-5 pt-2">
          {/* Card Type Selection */}
          <div>
            <label className="text-[12.5px] font-medium text-inksoft mb-2 block">
              Select Document Type
            </label>
            <div className="flex gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => setCardType("nid")}
                className={`text-[13px] px-3.5 py-2 rounded-[8px] border transition-colors flex items-center gap-1.5 ${
                  cardType === "nid"
                    ? "bg-ink text-paper border-ink font-medium"
                    : "border-line text-inksoft hover:border-ink hover:text-ink bg-paper"
                }`}
              >
                <Icon name="shield" size={14} /> National ID (NID)
              </button>
              <button
                type="button"
                onClick={() => setCardType("student_id")}
                className={`text-[13px] px-3.5 py-2 rounded-[8px] border transition-colors flex items-center gap-1.5 ${
                  cardType === "student_id"
                    ? "bg-ink text-paper border-ink font-medium"
                    : "border-line text-inksoft hover:border-ink hover:text-ink bg-paper"
                }`}
              >
                <Icon name="cap" size={14} /> Student ID Card
              </button>
            </div>
            <p className="text-[11.5px] text-inksoft mt-1.5">
              You can upload one side/part of your National ID or your Architecture/University Student ID card.
            </p>
          </div>

          {/* Single Photo Upload Box */}
          <div className="border border-line rounded-[10px] bg-paper p-5 space-y-3.5 max-w-lg">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-medium text-ink">
                Card Photo <span className="text-red-500">*</span>
              </label>
              {cardPreview && (
                <button
                  type="button"
                  onClick={() => setZoomModal({ url: cardPreview, label: "Uploaded Card Preview" })}
                  className="text-[11.5px] text-accent hover:underline flex items-center gap-1"
                >
                  <Icon name="eye" size={12} /> Inspect Photo
                </button>
              )}
            </div>

            {cardPreview ? (
              <div className="relative border border-line rounded-[8px] overflow-hidden bg-paperdim group">
                <img
                  src={cardPreview}
                  alt="ID Card Preview"
                  className="w-full h-44 object-contain"
                />
                <div className="absolute inset-0 bg-ink/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3.5 py-1.5 rounded-[6px] bg-surface text-ink text-[12.5px] font-medium hover:bg-paper"
                  >
                    Change Photo
                  </button>
                </div>
              </div>
            ) : (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-line hover:border-accent rounded-[8px] p-6 text-center cursor-pointer transition-colors bg-paperdim/50 hover:bg-paperdim flex flex-col items-center justify-center min-h-[160px]"
              >
                <span className="w-10 h-10 rounded-full bg-paper border border-line flex items-center justify-center text-inksoft mb-2">
                  <Icon name="camera" size={20} />
                </span>
                <span className="text-[13.5px] font-medium text-ink">
                  Click or drag to upload {cardType === "student_id" ? "Student ID" : "NID"} photo
                </span>
                <span className="text-[11.5px] text-inksoft mt-1">
                  JPG, PNG, or WEBP up to 8 MB
                </span>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleFilePick}
            />
          </div>

          {/* Requirements guidance */}
          <div className="p-3.5 rounded-[8px] bg-paperdim border border-line text-[12px] text-inksoft space-y-1 max-w-lg">
            <div className="font-semibold text-ink text-[12.5px]">Photo Guidance:</div>
            <ul className="list-disc list-inside space-y-0.5 pl-1">
              <li>Upload a clear photo of your National ID or university Student ID card.</li>
              <li>Make sure your name and picture/details are visible and not covered.</li>
              <li>Free allowance: You can post 1 project or accept 1 offer before verifying.</li>
            </ul>
          </div>

          {/* Error Message */}
          {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className={btnPrimary + " h-11 px-5"}
            >
              <Icon name="check" size={16} />
              {submitting ? "Uploading & Submitting…" : "Submit ID Card"}
            </button>

            {isEditing && (
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setError("");
                }}
                className={btnGhost + " h-11"}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {/* Lightbox / Zoom Modal */}
      {zoomModal && (
        <div
          className="fixed inset-0 z-50 bg-ink/80 flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setZoomModal(null)}
        >
          <div
            className="max-w-2xl w-full bg-surface border border-line rounded-[14px] overflow-hidden shadow-2xl space-y-3 p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <span className="font-display font-semibold text-[15px] text-ink">
                {zoomModal.label}
              </span>
              <button
                type="button"
                onClick={() => setZoomModal(null)}
                className="text-inksoft hover:text-ink text-[20px] leading-none px-2"
              >
                &times;
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-paper rounded-[8px] p-2">
              <img
                src={zoomModal.url}
                alt={zoomModal.label}
                className="max-w-full max-h-[70vh] object-contain rounded-[6px]"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
