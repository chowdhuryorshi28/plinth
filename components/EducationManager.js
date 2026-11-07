"use client";
import { useEffect, useState } from "react";
import { Icon, btnPrimary, btnGhost, btnText } from "./ProfileIcons";

const MAX_EDU = 5;
const DEGREES = [
  "Bachelor of Architecture (B.Arch)",
  "Bachelor's degree",
  "Master's degree",
  "Diploma",
  "HSC",
  "SSC",
  "Other",
];
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR + 8 - 1980 }, (_, i) => THIS_YEAR + 7 - i);

function yearsLabel(e) {
  if (e.is_current) return e.start_year + " \u2013 Present";
  if (e.end_year) return e.start_year + " \u2013 " + e.end_year;
  return String(e.start_year);
}

export function EducationList({ items }) {
  return (
    <div className="space-y-5">
      {items.map((e) => (
        <div key={e.id} className="flex gap-4">
          <span className="w-10 h-10 rounded-[10px] border border-line bg-paperdim flex items-center justify-center text-accent shrink-0">
            <Icon name="cap" size={18} />
          </span>
          <div className="min-w-0">
            <div className="font-display font-semibold text-[15px] text-ink break-words">{e.institution}</div>
            {(e.degree || e.field) && (
              <div className="text-[13px] text-inksoft mt-0.5 break-words">
                {[e.degree, e.field].filter(Boolean).join(" \u00B7 ")}
              </div>
            )}
            <div className="text-[12px] text-inksoft font-mono mt-0.5">{yearsLabel(e)}</div>
            {e.description && <p className="text-[13px] text-inksoft leading-relaxed mt-2 break-words whitespace-pre-line">{e.description}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

const emptyDraft = () => ({
  id: null, institution: "", degree: DEGREES[0], field: "", startYear: "", endYear: "", current: false, description: "",
});

export default function EducationManager({ supabase, userId, onChange }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const { data } = await supabase.from("profile_education").select("*").eq("profile_id", userId)
      .order("end_year", { ascending: false, nullsFirst: true })
      .order("start_year", { ascending: false });
    const list = data || [];
    setItems(list);
    setLoading(false);
    if (onChange) onChange(list.length);
  }

  useEffect(() => { load(); }, [userId]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  function startNew() {
    setError("");
    setNotice("");
    setDraft(emptyDraft());
  }

  function startEdit(e) {
    setError("");
    setNotice("");
    setDraft({
      id: e.id,
      institution: e.institution || "",
      degree: e.degree || DEGREES[0],
      field: e.field || "",
      startYear: String(e.start_year || ""),
      endYear: e.end_year ? String(e.end_year) : "",
      current: !!e.is_current,
      description: e.description || "",
    });
  }

  async function save() {
    if (!draft || saving) return;
    setError("");
    const institution = draft.institution.trim();
    const start = Number(draft.startYear);
    const end = draft.endYear ? Number(draft.endYear) : null;
    if (institution.length < 2) { setError("Enter the name of your school or university."); return; }
    if (!start) { setError("Choose the year you started."); return; }
    if (!draft.current && !end) { setError("Choose the end year, or tick \u201CI study here now\u201D."); return; }
    if (!draft.current && end < start) { setError("The end year can't be before the start year."); return; }

    setSaving(true);
    const row = {
      institution,
      degree: draft.degree || null,
      field: draft.field.trim() || null,
      start_year: start,
      end_year: draft.current ? null : end,
      is_current: draft.current,
      description: draft.description.trim() || null,
    };
    const result = draft.id
      ? await supabase.from("profile_education").update(row).eq("id", draft.id)
      : await supabase.from("profile_education").insert({ ...row, profile_id: userId });
    setSaving(false);
    if (result.error) { setError(result.error.message); return; }
    setDraft(null);
    setNotice("Education saved.");
    await load();
  }

  async function remove(e) {
    if (!window.confirm("Delete \u201C" + e.institution + "\u201D from your education?")) return;
    const { error: deleteError } = await supabase.from("profile_education").delete().eq("id", e.id);
    if (deleteError) { setError(deleteError.message); return; }
    setNotice("Education deleted.");
    await load();
  }

  const atLimit = items.length >= MAX_EDU;

  if (loading) return <section className="border border-line rounded-[14px] bg-surface p-6 text-[13.5px] text-inksoft">Loading education&hellip;</section>;

  return (
    <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
        <div>
          <h2 className="font-display font-extrabold text-[22px] text-ink">Education</h2>
          <p className="text-[13px] text-inksoft mt-1">{items.length} of {MAX_EDU} entries used</p>
        </div>
        {!draft && (
          <button type="button" onClick={startNew} disabled={atLimit} className={btnPrimary}>
            Add education <Icon name="plus" size={16} />
          </button>
        )}
      </div>

      {notice && (
        <p className="flex items-center gap-2 text-[13px] text-accent mb-4">
          <span className="w-5 h-5 rounded-full bg-accent text-white flex items-center justify-center"><Icon name="check" size={12} /></span>
          {notice}
        </p>
      )}
      {error && !draft && <p className="text-[12.5px] text-red-500 mb-4">{error}</p>}

      {draft && (
        <div className="rounded-[12px] border border-line bg-paperdim/40 p-5 space-y-4 mb-6">
          <h3 className="font-display font-bold text-[15px] text-ink">{draft.id ? "Edit education" : "Add education"}</h3>

          <div>
            <label htmlFor="eduInstitution" className="text-[12px] text-inksoft block mb-1">School or university</label>
            <input id="eduInstitution" name="eduInstitution" autoComplete="off" value={draft.institution}
              onChange={(e) => setDraft({ ...draft, institution: e.target.value.slice(0, 120) })}
              placeholder="e.g. Rajshahi University of Engineering & Technology"
              className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="eduDegree" className="text-[12px] text-inksoft block mb-1">Degree</label>
              <select id="eduDegree" name="eduDegree" value={draft.degree}
                onChange={(e) => setDraft({ ...draft, degree: e.target.value })}
                className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper">
                {(DEGREES.includes(draft.degree) ? DEGREES : [draft.degree, ...DEGREES]).map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="eduField" className="text-[12px] text-inksoft block mb-1">Field of study (optional)</label>
              <input id="eduField" name="eduField" autoComplete="off" value={draft.field}
                onChange={(e) => setDraft({ ...draft, field: e.target.value.slice(0, 80) })}
                placeholder="e.g. Architecture"
                className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="eduStart" className="text-[12px] text-inksoft block mb-1">Start year</label>
              <select id="eduStart" name="eduStart" value={draft.startYear}
                onChange={(e) => setDraft({ ...draft, startYear: e.target.value })}
                className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper">
                <option value="">Select&hellip;</option>
                {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="eduEnd" className="text-[12px] text-inksoft block mb-1">End year (or expected)</label>
              <select id="eduEnd" name="eduEnd" value={draft.endYear} disabled={draft.current}
                onChange={(e) => setDraft({ ...draft, endYear: e.target.value })}
                className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper disabled:opacity-40">
                <option value="">Select&hellip;</option>
                {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          </div>

          <label htmlFor="eduCurrent" className="flex items-center gap-2.5 text-[13px] text-ink cursor-pointer">
            <input id="eduCurrent" name="eduCurrent" type="checkbox" checked={draft.current}
              onChange={(e) => setDraft({ ...draft, current: e.target.checked, endYear: e.target.checked ? "" : draft.endYear })} />
            I study here now
          </label>

          <div>
            <label htmlFor="eduDesc" className="text-[12px] text-inksoft block mb-1">Notes (optional, {draft.description.length}/300)</label>
            <textarea id="eduDesc" name="eduDesc" rows={3} value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value.slice(0, 300) })}
              className="w-full px-3 py-2 rounded-[8px] border border-line text-[13.5px] text-ink resize-none bg-paper" />
          </div>

          {error && <p className="text-[12.5px] text-red-500">{error}</p>}

          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={saving} className={btnPrimary}>
              <Icon name="check" size={16} /> {saving ? "Saving\u2026" : "Save education"}
            </button>
            <button type="button" onClick={() => { setDraft(null); setError(""); }} disabled={saving} className={btnGhost}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {items.length === 0 && !draft ? (
        <div className="rounded-[12px] border border-dashed border-line py-10 text-center text-[13.5px] text-inksoft">
          No education added yet. Add your university so firms know where you study.
        </div>
      ) : (
        <div className="space-y-6">
          {items.map((e) => (
            <div key={e.id} className="flex items-start justify-between gap-4 flex-wrap">
              <div className="flex-1 min-w-[220px]">
                <EducationList items={[e]} />
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <button type="button" onClick={() => startEdit(e)} disabled={!!draft} className={btnText}>
                  <Icon name="pencil" size={15} /> Edit
                </button>
                <button type="button" onClick={() => remove(e)} disabled={!!draft} className={btnText + " hover:!text-red-500"}>
                  <Icon name="trash" size={15} /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}