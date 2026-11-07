"use client";
import { useState } from "react";

const REASONS = [
  ["spam", "Spam"],
  ["scam", "Scam or fraud"],
  ["inappropriate", "Inappropriate content"],
  ["harassment", "Harassment"],
  ["other", "Something else"],
];

export default function ReportButton({
  type,
  targetId,
  supabase,
  viewerId,
  ownerId,
  label = "Report",
  variant = "link",
  icon = null,
  className = "",
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  if (!viewerId || viewerId === ownerId) return null;

  if (done) {
    return <p className="text-[12px] text-inksoft text-center py-2">Thanks. We&apos;ll review your report.</p>;
  }

  async function submit() {
    if (!reason || busy) return;
    setBusy(true);
    setError("");
    const { error: rpcError } = await supabase.rpc("submit_report", {
      p_type: type,
      p_target: targetId,
      p_reason: reason,
      p_details: details.trim(),
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setDone(true);
  }

  if (!open) {
    if (variant === "button") {
      return (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={
            className ||
            "w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-line bg-paperdim hover:bg-surface text-inksoft hover:text-ink text-[13.5px] font-medium transition-colors"
          }
        >
          {icon}
          <span>{label}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className || "w-full text-[12.5px] text-inksoft hover:text-red-500 underline"}
      >
        {label}
      </button>
    );
  }

  const idPrefix = "report-" + type + "-" + String(targetId).slice(0, 8);

  return (
    <div className="border border-line rounded-2xl bg-surface p-4 space-y-3 shadow-lg">
      <div className="text-[13.5px] font-semibold text-ink">Report this {type}</div>
      <div>
        <label htmlFor={idPrefix + "-reason"} className="text-[12px] text-inksoft block mb-1">What is wrong?</label>
        <select
          id={idPrefix + "-reason"}
          name="reportReason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full h-10 px-3 rounded-lg border border-line text-[13px] text-ink bg-paper focus:outline-none focus:border-accent"
        >
          <option value="">Select&hellip;</option>
          {REASONS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={idPrefix + "-details"} className="text-[12px] text-inksoft block mb-1">Details (optional)</label>
        <textarea
          id={idPrefix + "-details"}
          name="reportDetails"
          value={details}
          onChange={(e) => setDetails(e.target.value.slice(0, 1000))}
          rows={3}
          className="w-full px-3 py-2 rounded-lg border border-line text-[13px] text-ink resize-none bg-paper focus:outline-none focus:border-accent"
        />
      </div>
      {error && <p className="text-[12.5px] text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={submit}
          disabled={!reason || busy}
          className="btn-press bg-ink text-paper hover:bg-accent hover:text-paper text-[12.5px] font-medium px-4 py-2 rounded-lg disabled:opacity-40 transition-colors"
        >
          {busy ? "Sending\u2026" : "Send report"}
        </button>
        <button
          type="button"
          onClick={() => { setOpen(false); setError(""); }}
          className="btn-press border border-line text-ink text-[12.5px] px-4 py-2 rounded-lg hover:bg-paperdim transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
