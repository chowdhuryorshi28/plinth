"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";
import {
  IconShieldCheck,
  VerificationStatusBadge,
  VerifiedBadge,
  PrimaryButton,
  SecondaryButton,
} from "./ui";
import { Icon, btnPrimary, btnGhost, btnText } from "./ProfileIcons";

const BUCKET = "project-files";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

function safeFileName(name) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function maskNid(nid) {
  if (!nid) return "";
  const str = String(nid).trim();
  if (str.length <= 4) return str;
  return "•".repeat(Math.max(4, str.length - 4)) + " " + str.slice(-4);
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
  const [isEditing, setIsEditing] = useState(false);
  const [nidNumber, setNidNumber] = useState("");
  const [frontFile, setFrontFile] = useState(null);
  const [frontPreview, setFrontPreview] = useState("");
  const [backFile, setBackFile] = useState(null);
  const [backPreview, setBackPreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successNotice, setSuccessNotice] = useState("");
  const [zoomModal, setZoomModal] = useState(null); // { url, label }

  const frontInputRef = useRef(null);
  const backInputRef = useRef(null);

  // Resolve current verification status: check profile first, then record
  const currentStatus =
    profile?.verification_status || record?.status || "unverified";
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
        // Table not found in schema cache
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
        setNidNumber(data.nid_number || "");
        if (data.nid_front_path) {
          setFrontPreview(getImageUrl(data.nid_front_path));
        }
        if (data.nid_back_path) {
          setBackPreview(getImageUrl(data.nid_back_path));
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

  function handleFilePick(type, e) {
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
    if (type === "front") {
      setFrontFile(file);
      setFrontPreview(url);
    } else {
      setBackFile(file);
      setBackPreview(url);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccessNotice("");

    const cleanNid = nidNumber.trim().replace(/\s+/g, "");
    if (!cleanNid || cleanNid.length < 8) {
      setError("Please enter a valid National ID number (at least 8 digits/characters).");
      return;
    }

    // Require both files unless re-submitting and paths already exist
    const hasFront = frontFile || record?.nid_front_path;
    const hasBack = backFile || record?.nid_back_path;

    if (!hasFront) {
      setError("Please upload the front photo of your National ID card.");
      return;
    }
    if (!hasBack) {
      setError("Please upload the back photo of your National ID card.");
      return;
    }

    setSubmitting(true);

    try {
      let frontPath = record?.nid_front_path || "";
      let backPath = record?.nid_back_path || "";

      // 1. Upload front photo if a new file is chosen
      if (frontFile) {
        const path = `verifications/${user.id}/front-${Date.now()}-${safeFileName(frontFile.name)}`;
        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(path, frontFile, { upsert: true });
        if (upErr) throw new Error("Could not upload front image: " + upErr.message);
        frontPath = path;
      }

      // 2. Upload back photo if a new file is chosen
      if (backFile) {
        const path = `verifications/${user.id}/back-${Date.now()}-${safeFileName(backFile.name)}`;
        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(path, backFile, { upsert: true });
        if (upErr) throw new Error("Could not upload back image: " + upErr.message);
        backPath = path;
      }

      // 3. Upsert record into profile_verifications
      const verifData = {
        user_id: user.id,
        user_email: user.email || "",
        nid_number: cleanNid,
        nid_front_path: frontPath,
        nid_back_path: backPath,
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

      // 4. Update profiles table to 'pending'
      const { error: pErr } = await supabase
        .from("profiles")
        .update({
          verification_status: "pending",
          verification_rejection_reason: null,
        })
        .eq("id", user.id);

      if (pErr) console.warn("Failed updating profile status directly:", pErr);

      // 5. Notify parent component to update profile state
      if (onProfileChange) {
        onProfileChange((prev) => ({
          ...prev,
          verification_status: "pending",
          verification_rejection_reason: null,
        }));
      }

      // 6. Send email notification (non-blocking)
      try {
        await fetch("/api/email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "nid_submitted",
            payload: {
              to: user.email || "",
              userName: profile?.display_name || "Agent",
              nidNumber: cleanNid,
            },
          }),
        });
      } catch (emailErr) {
        console.warn("Email alert skipped or failed:", emailErr);
      }

      setSuccessNotice("National ID submitted successfully! Our team is reviewing your documents.");
      setIsEditing(false);
      setFrontFile(null);
      setBackFile(null);
      await loadRecord();
    } catch (err) {
      setError(err.message || "An error occurred while submitting your NID.");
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
                National ID (NID) Verification
              </h2>
              <VerificationStatusBadge status={currentStatus} />
            </div>
            <p className="text-[13px] text-inksoft mt-0.5">
              Government ID verification required to post projects and accept client orders.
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
              ? "Re-submit NID"
              : currentStatus === "verified"
              ? "Update NID"
              : "Edit submission"}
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

      {/* Table missing warning for developer / admin */}
      {tableMissing && (
        <div className="p-4 rounded-[10px] bg-amber-500/10 border border-amber-500/30 text-amber-800 text-[13px] space-y-2">
          <div className="font-semibold flex items-center gap-2">
            <span>⚠️ Database Table Required</span>
          </div>
          <p>
            The table <code className="bg-amber-500/20 px-1 py-0.5 rounded font-mono">public.profile_verifications</code> has
            not been created in Supabase yet.
          </p>
          <p className="text-[12px] opacity-90">
            Please run the SQL script located at <code className="font-mono">supabase/verifications.sql</code> in your{" "}
            <strong>Supabase Dashboard ➔ SQL Editor</strong> to enable NID storage and admin reviews.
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
                    Verified Identity
                  </span>
                  <VerifiedBadge size={13} showLabel={false} />
                </div>
                <p className="text-[13px] text-inksoft mt-0.5">
                  Your identity has been authenticated. You have full permission to post projects and accept client orders.
                </p>
              </div>
            </div>
            {record?.nid_number && (
              <div className="sm:text-right shrink-0">
                <div className="text-[11px] uppercase tracking-wider text-inksoft">NID Number</div>
                <div className="font-mono text-[14px] text-ink font-semibold mt-0.5">
                  {maskNid(record.nid_number)}
                </div>
              </div>
            )}
          </div>

          {/* Thumbnails of verified card */}
          {(frontPreview || backPreview) && (
            <div className="pt-3 border-t border-emerald-500/15">
              <div className="text-[12px] text-inksoft mb-2 font-medium">Submitted Documents:</div>
              <div className="flex flex-wrap gap-3">
                {frontPreview && (
                  <button
                    type="button"
                    onClick={() => setZoomModal({ url: frontPreview, label: "NID Card — Front Side" })}
                    className="relative group border border-line rounded-[8px] overflow-hidden w-28 h-18 bg-paperdim hover:border-emerald-500 transition-colors"
                  >
                    <img
                      src={frontPreview}
                      alt="NID Front"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-ink/75 text-paper text-[10px] font-medium">
                      Front
                    </span>
                  </button>
                )}
                {backPreview && (
                  <button
                    type="button"
                    onClick={() => setZoomModal({ url: backPreview, label: "NID Card — Back Side" })}
                    className="relative group border border-line rounded-[8px] overflow-hidden w-28 h-18 bg-paperdim hover:border-emerald-500 transition-colors"
                  >
                    <img
                      src={backPreview}
                      alt="NID Back"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-ink/75 text-paper text-[10px] font-medium">
                      Back
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. PENDING STATE DISPLAY */}
      {currentStatus === "pending" && !isEditing && (
        <div className="border border-amber-500/25 rounded-[12px] bg-amber-500/5 p-5 md:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
              </span>
              <div>
                <h3 className="font-display font-bold text-[16px] text-amber-900">
                  Verification Under Review
                </h3>
                <p className="text-[13px] text-inksoft mt-1 leading-relaxed">
                  Your National ID card documents are currently being inspected by our administration team.
                  We will send a confirmation email to <strong className="text-ink">{user?.email}</strong> once your account is verified.
                </p>
                <div className="mt-3 inline-flex items-center gap-2 text-[12px] text-inksoft bg-paper border border-line px-2.5 py-1 rounded-[6px] font-mono">
                  <span>NID: {maskNid(nidNumber || record?.nid_number)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Card photo thumbnails */}
          {(frontPreview || backPreview) && (
            <div className="pt-3 border-t border-amber-500/15">
              <div className="text-[12px] text-inksoft mb-2 font-medium">Submitted Documents:</div>
              <div className="flex flex-wrap gap-3">
                {frontPreview && (
                  <button
                    type="button"
                    onClick={() => setZoomModal({ url: frontPreview, label: "NID Card — Front Side" })}
                    className="relative group border border-line rounded-[8px] overflow-hidden w-28 h-20 bg-paperdim hover:border-accent transition-colors"
                  >
                    <img
                      src={frontPreview}
                      alt="NID Front"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-ink/75 text-paper text-[10px] font-medium">
                      Front
                    </span>
                  </button>
                )}
                {backPreview && (
                  <button
                    type="button"
                    onClick={() => setZoomModal({ url: backPreview, label: "NID Card — Back Side" })}
                    className="relative group border border-line rounded-[8px] overflow-hidden w-28 h-20 bg-paperdim hover:border-accent transition-colors"
                  >
                    <img
                      src={backPreview}
                      alt="NID Back"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-ink/75 text-paper text-[10px] font-medium">
                      Back
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. REJECTED STATE DISPLAY (shown above form if editing or when rejected) */}
      {currentStatus === "rejected" && (
        <div className="border border-red-500/25 rounded-[12px] bg-red-500/5 p-4 md:p-5 space-y-2">
          <div className="flex items-center gap-2 text-red-600 font-semibold text-[14px]">
            <span className="w-5 h-5 rounded-full bg-red-500/15 flex items-center justify-center shrink-0">
              &times;
            </span>
            <span>Verification Declined</span>
          </div>
          <p className="text-[13px] text-inksoft leading-relaxed">
            Reason: <strong className="text-red-700">{rejectionReason || "Documents unclear or unreadable."}</strong>
          </p>
          <p className="text-[12.5px] text-inksoft">
            Please re-upload high-resolution, glare-free photos of both the front and back of your National ID card below.
          </p>
        </div>
      )}

      {/* 4. SUBMISSION / EDIT FORM */}
      {(currentStatus === "unverified" || isEditing || currentStatus === "rejected") && (
        <form onSubmit={handleSubmit} className="space-y-6 pt-2">
          {/* NID Number input */}
          <div>
            <label htmlFor="nidInput" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
              National ID Number <span className="text-red-500">*</span>
            </label>
            <input
              id="nidInput"
              required
              type="text"
              value={nidNumber}
              onChange={(e) => setNidNumber(e.target.value)}
              placeholder="e.g. 1995123456789 or 1234567890"
              maxLength={22}
              className="w-full max-w-md h-11 px-3.5 rounded-[8px] border border-line text-[14px] font-mono text-ink bg-paper focus:outline-none focus:border-accent"
            />
            <p className="text-[11.5px] text-inksoft mt-1">
              Enter your 10, 13, or 17-digit Bangladesh National ID (Smart Card or Old NID) number.
            </p>
          </div>

          {/* Two-side photo uploaders */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Front Side */}
            <div className="border border-line rounded-[10px] bg-paper p-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-[13px] font-medium text-ink">
                  1. Front Side of NID <span className="text-red-500">*</span>
                </label>
                {frontPreview && (
                  <button
                    type="button"
                    onClick={() => setZoomModal({ url: frontPreview, label: "Front Side Preview" })}
                    className="text-[11.5px] text-accent hover:underline flex items-center gap-1"
                  >
                    <Icon name="search" size={12} /> Preview
                  </button>
                )}
              </div>

              {frontPreview ? (
                <div className="relative border border-line rounded-[8px] overflow-hidden bg-paperdim group">
                  <img
                    src={frontPreview}
                    alt="NID Front Preview"
                    className="w-full h-36 object-contain"
                  />
                  <div className="absolute inset-0 bg-ink/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => frontInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-[6px] bg-surface text-ink text-[12px] font-medium hover:bg-paper"
                    >
                      Change Photo
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => frontInputRef.current?.click()}
                  className="border-2 border-dashed border-line hover:border-accent rounded-[8px] p-6 text-center cursor-pointer transition-colors bg-paperdim/50 hover:bg-paperdim flex flex-col items-center justify-center min-h-[140px]"
                >
                  <span className="w-9 h-9 rounded-full bg-paper border border-line flex items-center justify-center text-inksoft mb-2">
                    <Icon name="camera" size={18} />
                  </span>
                  <span className="text-[13px] font-medium text-ink">Upload Front Side</span>
                  <span className="text-[11.5px] text-inksoft mt-0.5">JPG, PNG, or WEBP up to 8 MB</span>
                </div>
              )}

              <input
                ref={frontInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleFilePick("front", e)}
              />
            </div>

            {/* Back Side */}
            <div className="border border-line rounded-[10px] bg-paper p-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-[13px] font-medium text-ink">
                  2. Back Side of NID <span className="text-red-500">*</span>
                </label>
                {backPreview && (
                  <button
                    type="button"
                    onClick={() => setZoomModal({ url: backPreview, label: "Back Side Preview" })}
                    className="text-[11.5px] text-accent hover:underline flex items-center gap-1"
                  >
                    <Icon name="search" size={12} /> Preview
                  </button>
                )}
              </div>

              {backPreview ? (
                <div className="relative border border-line rounded-[8px] overflow-hidden bg-paperdim group">
                  <img
                    src={backPreview}
                    alt="NID Back Preview"
                    className="w-full h-36 object-contain"
                  />
                  <div className="absolute inset-0 bg-ink/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => backInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-[6px] bg-surface text-ink text-[12px] font-medium hover:bg-paper"
                    >
                      Change Photo
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => backInputRef.current?.click()}
                  className="border-2 border-dashed border-line hover:border-accent rounded-[8px] p-6 text-center cursor-pointer transition-colors bg-paperdim/50 hover:bg-paperdim flex flex-col items-center justify-center min-h-[140px]"
                >
                  <span className="w-9 h-9 rounded-full bg-paper border border-line flex items-center justify-center text-inksoft mb-2">
                    <Icon name="camera" size={18} />
                  </span>
                  <span className="text-[13px] font-medium text-ink">Upload Back Side</span>
                  <span className="text-[11.5px] text-inksoft mt-0.5">JPG, PNG, or WEBP up to 8 MB</span>
                </div>
              )}

              <input
                ref={backInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleFilePick("back", e)}
              />
            </div>
          </div>

          {/* Guidelines checklist */}
          <div className="p-3.5 rounded-[8px] bg-paperdim border border-line text-[12px] text-inksoft space-y-1">
            <div className="font-semibold text-ink text-[12.5px]">Photo Requirements:</div>
            <ul className="list-disc list-inside space-y-0.5 pl-1">
              <li>Place your NID on a flat surface in good lighting without flash reflection.</li>
              <li>Ensure all 4 corners and card edges are completely visible.</li>
              <li>Text, date of birth, photo, and barcode must be sharp and legible.</li>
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
              {submitting ? "Uploading & Submitting…" : "Submit NID for Verification"}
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
