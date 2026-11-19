"use client";
import { useEffect, useRef, useState } from "react";
import { PORTFOLIO_CATEGORIES, MAX_PORTFOLIOS, MAX_PAGES, MAX_PDF_BYTES, getPages, storageUrl, isPdfItem } from "../lib/portfolio";
import PortfolioViewer from "./PortfolioViewer";
import { Icon, btnPrimary, btnGhost, btnText } from "./ProfileIcons";
import { HeartIcon } from "./VoteButton";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const FULL_WIDTH = 3200;
const THUMB_WIDTH = 520;

async function readSize(file) {
  const bmp = await createImageBitmap(file);
  const size = { w: bmp.width, h: bmp.height };
  if (bmp.close) bmp.close();
  return size;
}

async function toJpeg(file, maxWidth, quality) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bmp.width);
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("Could not process image.");
  return blob;
}

const emptyDraft = () => ({
  id: null,
  title: "",
  category: PORTFOLIO_CATEGORIES[0],
  projectDate: "",
  description: "",
  format: "images", // "images" | "pdf"
  pages: [],
  pdfFile: null,
  pdfFileName: "",
  pdfExistingPath: "",
  coverFile: null,
  coverPreview: "",
});

export default function PortfolioManager({ supabase, userId, onChange, ownerName = "" }) {
  const [items, setItems] = useState([]);
  const [featuredId, setFeaturedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [viewing, setViewing] = useState(null);
  const originalPaths = useRef([]);

  async function load() {
    const [{ data: portfolioData }, { data: profileData }] = await Promise.all([
      supabase.from("portfolio_items").select("*").eq("profile_id", userId).order("created_at", { ascending: false }),
      supabase.from("profiles").select("featured_portfolio_id").eq("id", userId).maybeSingle(),
    ]);
    const list = portfolioData || [];
    setItems(list);
    setFeaturedId(profileData?.featured_portfolio_id || null);
    setLoading(false);
    if (onChange) onChange(list.filter((it) => isPdfItem(it) || getPages(it).length > 0).length);
  }

  async function toggleFeatured(itemId) {
    const nextFeatured = featuredId === itemId ? null : itemId;
    const { error: updateErr } = await supabase
      .from("profiles")
      .update({ featured_portfolio_id: nextFeatured })
      .eq("id", userId);
    if (updateErr) {
      setError(updateErr.message);
    } else {
      setFeaturedId(nextFeatured);
      setNotice(nextFeatured ? "Featured portfolio updated." : "Featured portfolio cleared.");
    }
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
    originalPaths.current = [];
    setDraft(emptyDraft());
  }

  function startEdit(item) {
    setError("");
    setNotice("");
    const isPdf = isPdfItem(item);
    const pages = isPdf
      ? []
      : getPages(item).map((p, i) => ({
          key: "old-" + i + "-" + p.path,
          path: p.path,
          thumb: p.thumb,
          preview: storageUrl(supabase, p.thumb),
        }));

    originalPaths.current = isPdf
      ? [item.pdf_path, item.image_path].filter(Boolean)
      : getPages(item).flatMap((p) => [p.path, p.thumb]);

    setDraft({
      id: item.id,
      title: item.title || "",
      category: item.category || PORTFOLIO_CATEGORIES[0],
      projectDate: item.project_date || "",
      description: item.description || "",
      format: isPdf ? "pdf" : "images",
      pages,
      pdfFile: null,
      pdfFileName: isPdf ? (item.pdf_path ? item.pdf_path.split("/").pop() : "Existing PDF") : "",
      pdfExistingPath: item.pdf_path || (isPdf ? item.image_path : ""),
      coverFile: null,
      coverPreview: item.image_path ? storageUrl(supabase, item.thumb_paths?.[0] || item.image_path) : "",
    });
  }

  function cancelDraft() {
    if (draft) {
      draft.pages.forEach((p) => p.file && URL.revokeObjectURL(p.preview));
      if (draft.coverPreview && draft.coverFile) URL.revokeObjectURL(draft.coverPreview);
    }
    setDraft(null);
    setError("");
  }

  async function addFiles(e) {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    if (!picked.length || !draft) return;
    setError("");
    const room = MAX_PAGES - draft.pages.length;
    const messages = [];
    const accepted = [];
    for (const file of picked) {
      if (accepted.length >= room) {
        messages.push("A portfolio can have up to " + MAX_PAGES + " pages.");
        break;
      }
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        messages.push(file.name + ": use a JPG, PNG or WebP image.");
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        messages.push(file.name + ": each page must be under 25 MB.");
        continue;
      }
      try {
        const { w, h } = await readSize(file);
        if (w <= h) {
          messages.push(file.name + ": pages must be landscape (wider than tall).");
          continue;
        }
        accepted.push({
          key: "new-" + Date.now() + "-" + accepted.length + "-" + file.name,
          file,
          preview: URL.createObjectURL(file),
        });
      } catch (err) {
        messages.push(file.name + ": this image could not be read.");
      }
    }
    if (accepted.length) setDraft((d) => ({ ...d, pages: [...d.pages, ...accepted] }));
    if (messages.length) setError(messages.slice(0, 3).join(" "));
  }

  function handlePdfSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !draft) return;
    setError("");

    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a valid PDF file.");
      return;
    }

    if (file.size > MAX_PDF_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      setError(`PDF file size must be 10MB or less (selected file is ${mb}MB).`);
      return;
    }

    setDraft((d) => ({
      ...d,
      pdfFile: file,
      pdfFileName: file.name,
    }));
  }

  function handleCoverSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !draft) return;
    setError("");

    if (!file.type.startsWith("image/")) {
      setError("Cover must be an image (JPG or PNG).");
      return;
    }

    if (draft.coverPreview && draft.coverFile) {
      URL.revokeObjectURL(draft.coverPreview);
    }

    setDraft((d) => ({
      ...d,
      coverFile: file,
      coverPreview: URL.createObjectURL(file),
    }));
  }

  function movePage(index, direction) {
    setDraft((d) => {
      const pages = [...d.pages];
      const target = index + direction;
      if (target < 0 || target >= pages.length) return d;
      [pages[index], pages[target]] = [pages[target], pages[index]];
      return { ...d, pages };
    });
  }

  function removePage(index) {
    setDraft((d) => {
      const removed = d.pages[index];
      if (removed && removed.file) URL.revokeObjectURL(removed.preview);
      return { ...d, pages: d.pages.filter((_, i) => i !== index) };
    });
  }

  async function removeFromStorage(paths) {
    const own = paths.filter((p) => typeof p === "string" && p.startsWith("portfolio/" + userId + "/"));
    if (!own.length) return;
    try {
      await supabase.storage.from("project-files").remove([...new Set(own)]);
    } catch (e) {
      // safe fallback
    }
  }

  async function save() {
    if (!draft || saving) return;
    setError("");
    const title = draft.title.trim();
    if (title.length < 2) { setError("Give your portfolio a title."); return; }

    const itemId = draft.id || crypto.randomUUID();

    // PDF Mode
    if (draft.format === "pdf") {
      if (!draft.pdfFile && !draft.pdfExistingPath) {
        setError("Please select a PDF document (max 10MB).");
        return;
      }

      setSaving("Uploading PDF portfolio…");
      try {
        let pdfPath = draft.pdfExistingPath;
        if (draft.pdfFile) {
          const stamp = Date.now();
          const base = `portfolio/${userId}/${itemId}/${stamp}`;
          pdfPath = `${base}.pdf`;
          const upPdf = await supabase.storage
            .from("project-files")
            .upload(pdfPath, draft.pdfFile, { contentType: "application/pdf" });
          if (upPdf.error) throw new Error(upPdf.error.message);
        }

        let coverPath = draft.coverPreview && !draft.coverFile ? draft.coverPreview : "";
        let thumbPath = coverPath;

        if (draft.coverFile) {
          setSaving("Uploading cover image…");
          const stamp = Date.now();
          const base = `portfolio/${userId}/${itemId}/cover-${stamp}`;
          const fullBlob = await toJpeg(draft.coverFile, FULL_WIDTH, 0.86);
          const thumbBlob = await toJpeg(draft.coverFile, THUMB_WIDTH, 0.8);
          const upFull = await supabase.storage.from("project-files").upload(`${base}.jpg`, fullBlob, { contentType: "image/jpeg" });
          if (upFull.error) throw new Error(upFull.error.message);
          const upThumb = await supabase.storage.from("project-files").upload(`${base}-t.jpg`, thumbBlob, { contentType: "image/jpeg" });
          if (upThumb.error) throw new Error(upThumb.error.message);
          coverPath = `${base}.jpg`;
          thumbPath = `${base}-t.jpg`;
        }

        setSaving("Saving…");
        const row = {
          title,
          category: draft.category,
          project_date: draft.projectDate || null,
          description: draft.description.trim(),
          file_type: "pdf",
          pdf_path: pdfPath,
          image_path: coverPath || pdfPath,
          thumb_paths: thumbPath ? [thumbPath] : [],
        };

        const result = draft.id
          ? await supabase.from("portfolio_items").update(row).eq("id", draft.id)
          : await supabase.from("portfolio_items").insert({ ...row, id: itemId, profile_id: userId });

        if (result.error) throw new Error(result.error.message);

        setDraft(null);
        setNotice("PDF portfolio saved.");
        await load();
      } catch (err) {
        setError(err.message || "Failed to save PDF portfolio.");
      } finally {
        setSaving("");
      }
      return;
    }

    // Images Mode
    if (draft.pages.length === 0) {
      setError("Add at least one page.");
      return;
    }

    const paths = [];
    const thumbs = [];
    try {
      for (let i = 0; i < draft.pages.length; i++) {
        const page = draft.pages[i];
        if (page.file) {
          setSaving("Uploading page " + (i + 1) + " of " + draft.pages.length + "…");
          const stamp = Date.now() + "-" + i;
          const base = "portfolio/" + userId + "/" + itemId + "/" + stamp;
          const full = await toJpeg(page.file, FULL_WIDTH, 0.86);
          const thumb = await toJpeg(page.file, THUMB_WIDTH, 0.8);
          const up1 = await supabase.storage.from("project-files").upload(base + ".jpg", full, { contentType: "image/jpeg" });
          if (up1.error) throw new Error(up1.error.message);
          const up2 = await supabase.storage.from("project-files").upload(base + "-t.jpg", thumb, { contentType: "image/jpeg" });
          if (up2.error) throw new Error(up2.error.message);
          paths.push(base + ".jpg");
          thumbs.push(base + "-t.jpg");
        } else {
          paths.push(page.path);
          thumbs.push(page.thumb || page.path);
        }
      }

      setSaving("Saving…");
      const row = {
        title,
        category: draft.category,
        project_date: draft.projectDate || null,
        description: draft.description.trim(),
        file_type: "image",
        pdf_path: null,
        image_path: paths[0],
        image_paths: paths,
        thumb_paths: thumbs,
      };

      const result = draft.id
        ? await supabase.from("portfolio_items").update(row).eq("id", draft.id)
        : await supabase.from("portfolio_items").insert({ ...row, id: itemId, profile_id: userId });

      if (result.error) throw new Error(result.error.message);

      const kept = new Set([...paths, ...thumbs]);
      await removeFromStorage(originalPaths.current.filter((p) => !kept.has(p)));
      draft.pages.forEach((p) => p.file && URL.revokeObjectURL(p.preview));
      setDraft(null);
      setNotice("Portfolio saved.");
      await load();
    } catch (err) {
      setError(err.message || "Something went wrong. Please try again.");
    } finally {
      setSaving("");
    }
  }

  async function remove(item) {
    if (!window.confirm("Delete “" + (item.title || "this portfolio") + "”? This cannot be undone.")) return;
    setError("");
    const { error: deleteError } = await supabase.from("portfolio_items").delete().eq("id", item.id);
    if (deleteError) { setError(deleteError.message); return; }
    const cleanupPaths = isPdfItem(item)
      ? [item.pdf_path, item.image_path, ...(item.thumb_paths || [])].filter(Boolean)
      : getPages(item).flatMap((p) => [p.path, p.thumb]);
    await removeFromStorage(cleanupPaths);
    setNotice("Portfolio deleted.");
    await load();
  }

  const atLimit = items.length >= MAX_PORTFOLIOS;

  if (loading) return <section className="border border-line rounded-[14px] bg-surface p-6 text-[13.5px] text-inksoft">Loading portfolios…</section>;

  return (
    <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
        <div>
          <h2 className="font-display font-extrabold text-[22px] text-ink">Portfolio</h2>
          <p className="text-[13px] text-inksoft mt-1">{items.length} of {MAX_PORTFOLIOS} portfolios used</p>
        </div>
        {!draft && (
          <button
            type="button"
            onClick={startNew}
            disabled={atLimit}
            className={`${btnPrimary} ${atLimit ? "opacity-50 cursor-not-allowed" : ""}`}
            title={atLimit ? "Maximum 3 portfolios reached" : "Add portfolio"}
          >
            <Icon name="plus" size={16} /> Add portfolio
          </button>
        )}
      </div>

      {notice && (
        <p className="text-[13px] text-accent mb-4 flex items-center gap-2">
          <span className="w-5 h-5 rounded-full bg-accent text-white flex items-center justify-center"><Icon name="check" size={12} /></span>
          {notice}
        </p>
      )}
      {error && !draft && <p className="text-[12.5px] text-red-500 mb-4">{error}</p>}

      {/* ── Add / Edit Portfolio Form ── */}
      {draft && (
        <div className="rounded-[14px] border border-line bg-paperdim/40 p-5 sm:p-6 space-y-5 mb-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
            <h3 className="font-display font-bold text-[16px] text-ink">
              {draft.id ? "Edit portfolio" : "New portfolio"}
            </h3>
            <button type="button" onClick={cancelDraft} className="text-[12.5px] text-inksoft hover:text-ink">
              ✕ Cancel
            </button>
          </div>

          {/* ── Choice: Images or PDF Document ── */}
          <div>
            <label className="text-[12px] font-semibold text-ink uppercase tracking-wider block mb-2 font-mono">
              Upload Format
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDraft({ ...draft, format: "images" })}
                className={`p-3.5 rounded-[10px] border text-left transition-all flex items-center gap-3 ${
                  draft.format === "images"
                    ? "border-accent bg-accent/10 text-ink ring-2 ring-accent/30 shadow-sm"
                    : "border-line bg-paper text-inksoft hover:text-ink hover:border-ink/30"
                }`}
              >
                <span className="text-[24px]">🖼️</span>
                <div>
                  <div className="font-semibold text-[13.5px] text-ink">Image Gallery</div>
                  <div className="text-[11.5px] text-inksoft">Up to 12 landscape pages (A3 / 16:10)</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDraft({ ...draft, format: "pdf" })}
                className={`p-3.5 rounded-[10px] border text-left transition-all flex items-center gap-3 ${
                  draft.format === "pdf"
                    ? "border-accent bg-accent/10 text-ink ring-2 ring-accent/30 shadow-sm"
                    : "border-line bg-paper text-inksoft hover:text-ink hover:border-ink/30"
                }`}
              >
                <span className="text-[24px]">📄</span>
                <div>
                  <div className="font-semibold text-[13.5px] text-ink">PDF Portfolio</div>
                  <div className="text-[11.5px] text-inksoft">Full document & seamless viewer (Max 10MB)</div>
                </div>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="pfTitle" className="text-[12px] text-inksoft block mb-1">Title</label>
            <input
              id="pfTitle"
              name="pfTitle"
              autoComplete="off"
              placeholder="e.g. Minimalist Villa Project"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value.slice(0, 80) })}
              className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pfCategory" className="text-[12px] text-inksoft block mb-1">Category</label>
              <select
                id="pfCategory"
                name="pfCategory"
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper"
              >
                {(PORTFOLIO_CATEGORIES.includes(draft.category) ? PORTFOLIO_CATEGORIES : [draft.category, ...PORTFOLIO_CATEGORIES]).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pfDate" className="text-[12px] text-inksoft block mb-1">Project date (optional)</label>
              <input
                id="pfDate"
                name="pfDate"
                type="date"
                value={draft.projectDate}
                onChange={(e) => setDraft({ ...draft, projectDate: e.target.value })}
                className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pfDesc" className="text-[12px] text-inksoft block mb-1">
              About this project ({draft.description.length}/600)
            </label>
            <textarea
              id="pfDesc"
              name="pfDesc"
              rows={3}
              placeholder="Brief description of the design concept, tools used, or site context…"
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value.slice(0, 600) })}
              className="w-full px-3 py-2 rounded-[8px] border border-line text-[13.5px] text-ink resize-none bg-paper"
            />
          </div>

          {/* ── Conditional Content: PDF vs Images ── */}
          {draft.format === "pdf" ? (
            <div className="space-y-4 pt-2 border-t border-line">
              <div>
                <label className="text-[12px] text-ink font-semibold block mb-1.5">
                  PDF Document (Max 10MB)
                </label>
                <div className="border border-dashed border-line rounded-[10px] p-5 text-center bg-paper hover:border-accent transition-colors">
                  <input
                    id="pfPdfFile"
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    onChange={handlePdfSelect}
                  />
                  <label htmlFor="pfPdfFile" className="cursor-pointer block">
                    <div className="text-[28px] mb-1">📄</div>
                    {draft.pdfFileName ? (
                      <div className="text-[13px] text-accent font-medium">
                        Selected: <span className="underline">{draft.pdfFileName}</span>
                      </div>
                    ) : (
                      <>
                        <div className="text-[13px] font-semibold text-ink">Click to upload PDF document</div>
                        <div className="text-[11.5px] text-inksoft mt-1">Maximum file size: 10 MB</div>
                      </>
                    )}
                  </label>
                </div>
              </div>

              <div>
                <label className="text-[12px] text-inksoft block mb-1.5">
                  Cover Image (Optional): Upload a render or drawing to display on showcase cards
                </label>
                <div className="flex items-center gap-4">
                  {draft.coverPreview ? (
                    <div className="relative w-36 aspect-[16/10] rounded-[8px] overflow-hidden border border-line bg-paperdim shrink-0">
                      <img src={draft.coverPreview} alt="Cover" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, coverFile: null, coverPreview: "" })}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white text-[11px] flex items-center justify-center"
                      >
                        ✕
                      </button>
                    </div>
                  ) : null}

                  <label
                    htmlFor="pfCoverFile"
                    className="cursor-pointer px-3.5 py-2 rounded-[8px] border border-line bg-paper text-ink text-[12.5px] font-medium hover:border-accent hover:text-accent transition-colors inline-flex items-center gap-1.5"
                  >
                    <span>🖼️</span> {draft.coverPreview ? "Change cover image" : "Upload cover image"}
                  </label>
                  <input
                    id="pfCoverFile"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleCoverSelect}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="pt-2 border-t border-line">
              <div className="text-[12px] text-inksoft mb-2.5">
                Pages ({draft.pages.length}/{MAX_PAGES}). Landscape architectural pages work best (16:10 or A3 landscape).
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {draft.pages.map((p, i) => (
                  <div key={p.key} className="border border-line rounded-[8px] overflow-hidden bg-paperdim">
                    <div className="relative aspect-[16/10]">
                      <img src={p.preview} alt={"Page " + (i + 1)} className="w-full h-full object-cover" />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono">{i + 1}</span>
                      <button
                        type="button"
                        onClick={() => removePage(i)}
                        aria-label={"Remove page " + (i + 1)}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white text-[11px] flex items-center justify-center"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="flex items-center justify-between px-2 py-1.5">
                      <button
                        type="button"
                        disabled={i === 0}
                        onClick={() => movePage(i, -1)}
                        aria-label="Move earlier"
                        className="text-[13px] text-inksoft hover:text-ink disabled:opacity-30 px-1"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        disabled={i === draft.pages.length - 1}
                        onClick={() => movePage(i, 1)}
                        aria-label="Move later"
                        className="text-[13px] text-inksoft hover:text-ink disabled:opacity-30 px-1"
                      >
                        →
                      </button>
                    </div>
                  </div>
                ))}
                {draft.pages.length < MAX_PAGES && (
                  <label
                    htmlFor="pfFiles"
                    className="aspect-[16/10] rounded-[8px] border border-dashed border-line flex flex-col items-center justify-center text-[12px] text-inksoft cursor-pointer hover:border-accent hover:text-ink bg-paper"
                  >
                    <Icon name="plus" size={20} />
                    <span className="mt-1">Add pages</span>
                  </label>
                )}
              </div>
              <input
                id="pfFiles"
                name="pfFiles"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={addFiles}
              />
            </div>
          )}

          {error && <p className="text-[12.5px] text-red-500">{error}</p>}
          {saving && <p className="text-[12.5px] text-accent font-medium animate-pulse">{saving}</p>}

          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={save} disabled={!!saving} className={btnPrimary}>
              <Icon name="check" size={16} /> {saving ? "Saving…" : "Save portfolio"}
            </button>
            <button type="button" onClick={cancelDraft} disabled={!!saving} className={btnGhost}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ── Portfolio Items Grid ── */}
      {items.length === 0 && !draft ? (
        <div className="rounded-[12px] border border-dashed border-line py-12 text-center text-[13.5px] text-inksoft">
          No portfolio yet. Add your first one so firms and clients can view your work.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => {
            const isPdf = isPdfItem(item);
            const pages = isPdf ? [] : getPages(item);
            const cover = isPdf
              ? (item.thumb_paths?.[0] ? storageUrl(supabase, item.thumb_paths[0]) : "")
              : (pages[0] ? storageUrl(supabase, pages[0].thumb) : "");
            const isFeatured = featuredId === item.id;

            return (
              <div
                key={item.id}
                className={`border rounded-[14px] bg-paper overflow-hidden flex flex-col justify-between transition-all hover:border-accent/40 ${
                  isFeatured ? "border-accent ring-1 ring-accent" : "border-line"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setViewing(item)}
                  className="block w-full text-left relative aspect-[16/10] bg-paperdim overflow-hidden group"
                  aria-label={"View " + item.title}
                >
                  {cover ? (
                    <img src={cover} alt={item.title} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-inksoft">
                      <span className="text-[24px] mb-1">{isPdf ? "📄" : "🖼️"}</span>
                      <span className="text-[11.5px] font-medium">{isPdf ? "PDF Document" : "No preview"}</span>
                    </div>
                  )}

                  <div className="absolute top-2 inset-x-2 flex items-center justify-between gap-2 pointer-events-none">
                    {isFeatured ? (
                      <span className="px-2 py-0.5 rounded-[4px] bg-accent text-white text-[10.5px] font-semibold tracking-wide shadow-sm">
                        Featured
                      </span>
                    ) : <span />}

                    {isPdf ? (
                      <span className="px-2 py-0.5 rounded-full bg-accent text-white text-[10px] font-mono font-bold tracking-wider shadow-sm flex items-center gap-1">
                        <span>📄</span> PDF
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-black/65 text-white text-[10.5px] font-mono">
                        {pages.length} {pages.length === 1 ? "page" : "pages"}
                      </span>
                    )}
                  </div>
                </button>

                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-display font-bold text-[14.5px] text-ink break-words line-clamp-1">{item.title}</h3>
                    {item.category && <p className="text-[12px] text-inksoft mt-0.5">{item.category}</p>}
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-line flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <button type="button" onClick={() => setViewing(item)} className={btnText + " !text-accent hover:!text-ink"}>
                        <Icon name="eye" size={14} /> View
                      </button>
                      <button type="button" onClick={() => startEdit(item)} disabled={!!draft} className={btnText}>
                        <Icon name="pencil" size={14} /> Edit
                      </button>
                      <button type="button" onClick={() => remove(item)} disabled={!!draft} className={btnText + " hover:!text-red-500"}>
                        <Icon name="trash" size={14} /> Delete
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleFeatured(item.id)}
                      disabled={!!draft}
                      className={`text-[11.5px] font-medium px-2 py-1 rounded-[4px] transition-colors border ${
                        isFeatured
                          ? "bg-accent/10 border-accent text-accent hover:bg-accent/20"
                          : "border-line text-inksoft hover:text-ink hover:border-ink"
                      }`}
                    >
                      {isFeatured ? "Featured" : "Feature"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewing && (
        <PortfolioViewer
          item={viewing}
          owner={{ id: userId, name: ownerName }}
          supabase={supabase}
          onClose={() => setViewing(null)}
        />
      )}
    </section>
  );
}
