"use client";
import { useState } from "react";

const REASONS = [
  ["spam", "Spam"],
  ["scam", "Scam or fraud"],
  ["inappropriate", "Inappropriate content"],
  ["harassment", "Harassment"],
  ["other", "Something else"],
];

export default function ReportButton({ type, targetId, supabase, viewerId, ownerId, label = "Report" }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  if (!viewerId || viewerId === ownerId) return null;

  if (done) {
    return <p className="text-[12px] text-inksoft text-center">Thanks. We&apos;ll review your report.</p>;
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
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full text-[12.5px] text-inksoft hover:text-red-500 underline">
        {label}
      </button>
    );
  }

  const idPrefix = "report-" + type + "-" + String(targetId).slice(0, 8);

  return (
    <div className="border border-line rounded-[6px] bg-surface p-4 space-y-3">
      <div className="text-[13px] font-medium text-ink">Report this {type}</div>
      <div>
        <label htmlFor={idPrefix + "-reason"} className="text-[12px] text-inksoft block mb-1">What is wrong?</label>
        <select id={idPrefix + "-reason"} name="reportReason" value={reason} onChange={(e) => setReason(e.target.value)}
          className="w-full h-10 px-3 rounded-[4px] border border-line text-[13px] text-ink bg-paper">
          <option value="">Select&hellip;</option>
          {REASONS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={idPrefix + "-details"} className="text-[12px] text-inksoft block mb-1">Details (optional)</label>
        <textarea id={idPrefix + "-details"} name="reportDetails" value={details}
          onChange={(e) => setDetails(e.target.value.slice(0, 1000))} rows={3}
          className="w-full px-3 py-2 rounded-[4px] border border-line text-[13px] text-ink resize-none bg-paper" />
      </div>
      {error && <p className="text-[12.5px] text-red-500">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={!reason || busy}
          className="btn-press bg-ink text-paper hover:bg-accent text-[12.5px] font-medium px-3 py-1.5 rounded-[4px] disabled:opacity-40">
          {busy ? "Sending\u2026" : "Send report"}
        </button>
        <button type="button" onClick={() => { setOpen(false); setError(""); }}
          className="btn-press border border-line text-ink text-[12.5px] px-3 py-1.5 rounded-[4px]">
          Cancel
        </button>
      </div>
    </div>
  );
}