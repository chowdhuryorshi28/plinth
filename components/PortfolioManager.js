"use client";
import { useEffect, useRef, useState } from "react";
import { PORTFOLIO_CATEGORIES, MAX_PORTFOLIOS, MAX_PAGES, MAX_PDF_BYTES, getPages, storageUrl, isPdfItem } from "../lib/portfolio";
import { renderPdfPageThumbnails, renderPdfPageCover } from "../lib/pdfCover";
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
  pdfPages: [],
  pdfTotalPages: 0,
  selectedCoverPage: null,
  coverPreview: "",
  coverExistingPath: "",
  thumbExistingPath: "",
});

export default function PortfolioManager({ supabase, userId, onChange, ownerName = "" }) {
  const [items, setItems] = useState([]);
  const [featuredId, setFeaturedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState("");
  const [generatingCover, setGeneratingCover] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [viewing, setViewing] = useState(null);
  const [pdfPickerOpen, setPdfPickerOpen] = useState(false);
  const [dragOverPdf, setDragOverPdf] = useState(false);
  const [dragOverImages, setDragOverImages] = useState(false);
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

    const existingCoverPath = isPdf && item.image_path && !item.image_path.toLowerCase().endsWith(".pdf")
      ? item.image_path
      : "";
    const existingThumbPath = isPdf ? (item.thumb_paths?.[0] || existingCoverPath) : "";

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
      pdfPages: [],
      pdfTotalPages: 0,
      selectedCoverPage: null,
      coverPreview: existingThumbPath ? storageUrl(supabase, existingThumbPath) : "",
      coverExistingPath: existingCoverPath,
      thumbExistingPath: existingThumbPath,
    });
  }

  function cancelDraft() {
    if (draft) {
      draft.pages.forEach((p) => p.file && URL.revokeObjectURL(p.preview));
      (draft.pdfPages || []).forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl));
      if (draft.coverPreview && draft.coverPreview.startsWith("blob:")) URL.revokeObjectURL(draft.coverPreview);
    }
    setDraft(null);
    setError("");
  }

  async function processImageFiles(files) {
    const picked = Array.from(files || []);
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

  function addFiles(e) {
    processImageFiles(e.target.files);
    e.target.value = "";
  }

  async function processPdfFile(file) {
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

    (draft.pdfPages || []).forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl));
    if (draft.coverPreview && draft.coverPreview.startsWith("blob:")) {
      URL.revokeObjectURL(draft.coverPreview);
    }

    setDraft((d) => (d ? {
      ...d,
      pdfFile: file,
      pdfFileName: file.name,
      pdfPages: [],
      pdfTotalPages: 0,
      selectedCoverPage: null,
      coverPreview: "",
    } : d));

    setPdfPickerOpen(true);
    setGeneratingCover(true);
    try {
      const { totalPages, pages } = await renderPdfPageThumbnails(file);
      setDraft((d) => {
        if (!d || d.pdfFile !== file) {
          pages.forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl));
          return d;
        }
        return {
          ...d,
          pdfPages: pages,
          pdfTotalPages: totalPages,
          selectedCoverPage: null,
          coverPreview: "",
        };
      });
    } catch (err) {
      console.error("PDF page preview failed:", err);
      setError("Could not read PDF pages (" + (err?.message || "unknown error") + ").");
      setPdfPickerOpen(false);
    } finally {
      setGeneratingCover(false);
    }
  }

  function handlePdfSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    processPdfFile(file);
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

      if (draft.pdfFile && !draft.selectedCoverPage) {
        setPdfPickerOpen(true);
        setError("Please choose a frame from your PDF to use as the cover.");
        return;
      }

      setPdfPickerOpen(false);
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

        let coverPath = draft.coverExistingPath || "";
        let thumbPath = draft.thumbExistingPath || coverPath;

        if (draft.pdfFile) {
          const targetPage = draft.selectedCoverPage || 1;
          setSaving(`Generating cover from page ${targetPage}…`);
          const rendered = await renderPdfPageCover(draft.pdfFile, targetPage);
          if (rendered.previewUrl) URL.revokeObjectURL(rendered.previewUrl);

          setSaving("Uploading PDF cover…");
          const stamp = Date.now();
          const base = `portfolio/${userId}/${itemId}/cover-${stamp}`;
          const upFull = await supabase.storage.from("project-files").upload(`${base}.jpg`, rendered.fullBlob, { contentType: "image/jpeg" });
          if (upFull.error) throw new Error(upFull.error.message);
          const upThumb = await supabase.storage.from("project-files").upload(`${base}-t.jpg`, rendered.thumbBlob, { contentType: "image/jpeg" });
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
                <div className="w-10 h-10 rounded-[8px] bg-accent/10 text-accent flex items-center justify-center shrink-0">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect width="18" height="18" x="3" y="3" rx="2" ry="2"/>
                    <circle cx="9" cy="9" r="2"/>
                    <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
                  </svg>
                </div>
                <div>
                  <div className="font-semibold text-[13.5px] text-ink">Image Gallery</div>
                  <div className="text-[11.5px] text-inksoft">Up to 12 landscape images (any ratio)</div>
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
                <div className="w-10 h-10 rounded-[8px] bg-accent/10 text-accent flex items-center justify-center shrink-0">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <line x1="16" y1="13" x2="8" y2="13"/>
                    <line x1="16" y1="17" x2="8" y2="17"/>
                    <line x1="10" y1="9" x2="8" y2="9"/>
                  </svg>
                </div>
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
                <div
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverPdf(true); }}
                  onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverPdf(true); }}
                  onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverPdf(false); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverPdf(false);
                    if (e.dataTransfer.files?.length) processPdfFile(e.dataTransfer.files[0]);
                  }}
                  className={`border-2 border-dashed rounded-[12px] p-6 text-center transition-all cursor-pointer ${
                    dragOverPdf
                      ? "border-accent bg-accent/15 ring-4 ring-accent/20 scale-[1.01]"
                      : "border-line bg-paper hover:border-accent/60 hover:bg-paperdim/50"
                  }`}
                >
                  <input
                    id="pfPdfFile"
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    onChange={handlePdfSelect}
                  />
                  <label htmlFor="pfPdfFile" className="cursor-pointer block">
                    <div className="w-12 h-12 rounded-full bg-accent/10 text-accent flex items-center justify-center mx-auto mb-2.5">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/>
                        <polyline points="14 2 14 8 20 8"/>
                        <line x1="16" y1="13" x2="8" y2="13"/>
                        <line x1="16" y1="17" x2="8" y2="17"/>
                        <line x1="10" y1="9" x2="8" y2="9"/>
                      </svg>
                    </div>
                    {draft.pdfFileName ? (
                      <div className="text-[13px] text-accent font-medium">
                        Selected: <span className="underline font-semibold">{draft.pdfFileName}</span>
                        <div className="text-[11.5px] text-inksoft mt-1">Drag another PDF here or click to change</div>
                      </div>
                    ) : (
                      <>
                        <div className="text-[13.5px] font-semibold text-ink">
                          {dragOverPdf ? "Drop your PDF file here" : "Drag and drop PDF portfolio here"}
                        </div>
                        <div className="text-[12px] text-accent font-medium mt-1">or click to browse from device</div>
                        <div className="text-[11px] text-inksoft mt-1 font-mono">Maximum file size: 10 MB</div>
                      </>
                    )}
                  </label>
                </div>
              </div>

              <div className="rounded-[10px] border border-line bg-paper p-3.5 flex items-center justify-between gap-3.5 flex-wrap">
                <div className="flex items-center gap-3.5">
                  {draft.coverPreview ? (
                    <div className="w-28 aspect-[16/10] rounded-[8px] overflow-hidden border border-line bg-paperdim shrink-0 shadow-sm">
                      <img src={draft.coverPreview} alt="Selected PDF cover frame" className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <div className="w-28 aspect-[16/10] rounded-[8px] border border-dashed border-line bg-paperdim flex items-center justify-center shrink-0 text-[11px] text-inksoft">
                      No frame yet
                    </div>
                  )}
                  <div className="text-[12px] text-inksoft leading-relaxed">
                    <div className="font-semibold text-ink">
                      {draft.selectedCoverPage
                        ? `Cover Frame: Page ${draft.selectedCoverPage}`
                        : draft.coverPreview
                          ? "Current Cover Frame"
                          : "Choose a Cover Frame"}
                    </div>
                    {draft.pdfFile
                      ? draft.selectedCoverPage
                        ? "You can change the cover frame any time before creating your portfolio."
                        : "Pick any page from your uploaded PDF to use as the cover."
                      : "Upload a PDF above to open it and choose a frame for the cover."}
                  </div>
                </div>

                {draft.pdfFile && (
                  <button
                    type="button"
                    onClick={() => setPdfPickerOpen(true)}
                    className={btnGhost + " !py-1.5 !px-3 !text-[12px]"}
                  >
                    {draft.selectedCoverPage ? "Change frame" : "Choose frame"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="pt-2 border-t border-line">
              <div className="text-[12px] text-inksoft mb-2.5">
                Pages ({draft.pages.length}/{MAX_PAGES}). Any landscape image is accepted (wider than tall).
              </div>

              {/* Dedicated Drag and Drop Zone for Gallery */}
              {draft.pages.length < MAX_PAGES && (
                <div
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverImages(true); }}
                  onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverImages(true); }}
                  onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverImages(false); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverImages(false);
                    if (e.dataTransfer.files?.length) processImageFiles(e.dataTransfer.files);
                  }}
                  className={`border-2 border-dashed rounded-[12px] p-5 mb-4 text-center transition-all cursor-pointer ${
                    dragOverImages
                      ? "border-accent bg-accent/15 ring-4 ring-accent/20 scale-[1.01]"
                      : "border-line bg-paper hover:border-accent/60 hover:bg-paperdim/50"
                  }`}
                >
                  <label htmlFor="pfFiles" className="cursor-pointer block">
                    <div className="w-10 h-10 rounded-full bg-accent/10 text-accent flex items-center justify-center mx-auto mb-2">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="17 8 12 3 7 8"/>
                        <line x1="12" y1="3" x2="12" y2="15"/>
                      </svg>
                    </div>
                    <div className="text-[13.5px] font-semibold text-ink">
                      {dragOverImages ? "Drop landscape image pages here" : "Drag and drop portfolio pages here"}
                    </div>
                    <div className="text-[12px] text-accent font-medium mt-0.5">or click to browse multiple files</div>
                    <div className="text-[11px] text-inksoft mt-1">
                      JPG, PNG or WebP · Any landscape image · up to {MAX_PAGES - draft.pages.length} more pages
                    </div>
                  </label>
                </div>
              )}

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
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverImages(true); }}
                    onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverImages(true); }}
                    onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setDragOverImages(false); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragOverImages(false);
                      if (e.dataTransfer.files?.length) processImageFiles(e.dataTransfer.files);
                    }}
                    className={`aspect-[16/10] rounded-[8px] border-2 border-dashed flex flex-col items-center justify-center text-[12px] cursor-pointer transition-all bg-paper ${
                      dragOverImages ? "border-accent bg-accent/15 text-accent" : "border-line text-inksoft hover:border-accent hover:text-ink"
                    }`}
                  >
                    <Icon name="plus" size={20} />
                    <span className="mt-1 font-medium">Add pages</span>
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
                      {isPdf ? <Icon name="doc" size={26} className="text-inksoft mb-1" /> : <Icon name="image" size={26} className="text-inksoft mb-1" />}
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
                        <Icon name="doc" size={11} className="text-white" /> PDF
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

      {pdfPickerOpen && draft && draft.format === "pdf" && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Choose PDF cover frame"
        >
          <div className="w-full max-w-4xl max-h-[90vh] rounded-[16px] border border-line bg-surface shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-[17px] text-ink">
                  Choose a frame for your portfolio cover
                </h3>
                <p className="text-[12.5px] text-inksoft mt-0.5">
                  Click any page from <span className="font-medium text-ink">{draft.pdfFileName}</span> to set it as the cover
                  {draft.pdfTotalPages > (draft.pdfPages?.length || 0)
                    ? ` (showing first ${draft.pdfPages.length} of ${draft.pdfTotalPages} pages)`
                    : ""}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPdfPickerOpen(false)}
                className="text-[13px] text-inksoft hover:text-ink px-2 py-1"
                aria-label="Close frame picker"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 bg-paperdim/30">
              {generatingCover ? (
                <div className="py-16 text-center text-[13.5px] text-inksoft animate-pulse">
                  Opening PDF pages…
                </div>
              ) : draft.pdfPages?.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {draft.pdfPages.map((pg) => {
                    const active = draft.selectedCoverPage === pg.pageNumber;
                    return (
                      <button
                        key={pg.pageNumber}
                        type="button"
                        onClick={() =>
                          setDraft((d) =>
                            d ? { ...d, selectedCoverPage: pg.pageNumber, coverPreview: pg.previewUrl } : d
                          )
                        }
                        className={`group relative aspect-[16/10] rounded-[10px] overflow-hidden border-2 transition-all bg-paper text-left ${
                          active
                            ? "border-accent ring-4 ring-accent/25 shadow-lg scale-[1.01]"
                            : "border-line hover:border-accent/60 opacity-90 hover:opacity-100"
                        }`}
                      >
                        <img src={pg.previewUrl} alt={`Page ${pg.pageNumber}`} className="w-full h-full object-cover" />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 text-white text-[11px] font-mono">
                          Page {pg.pageNumber}
                        </span>
                        {active && (
                          <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-[6px] bg-accent text-white text-[11px] font-semibold shadow-sm">
                            Selected Cover
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="py-12 text-center text-[13px] text-inksoft">
                  No pages available to preview.
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-line bg-surface flex items-center justify-between gap-3 flex-wrap">
              <div className="text-[12.5px] text-inksoft">
                {draft.selectedCoverPage
                  ? `Page ${draft.selectedCoverPage} selected as cover`
                  : "Select one frame above to continue"}
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPdfPickerOpen(false)}
                  className={btnGhost}
                >
                  Back
                </button>
                {draft.title.trim().length >= 2 ? (
                  <button
                    type="button"
                    disabled={!draft.selectedCoverPage || !!saving}
                    onClick={save}
                    className={`${btnPrimary} ${!draft.selectedCoverPage ? "opacity-50 cursor-not-allowed" : ""}`}
                  >
                    <Icon name="check" size={16} /> {draft.id ? "Save Portfolio" : "Create Portfolio"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!draft.selectedCoverPage}
                    onClick={() => setPdfPickerOpen(false)}
                    className={`${btnPrimary} ${!draft.selectedCoverPage ? "opacity-50 cursor-not-allowed" : ""}`}
                  >
                    <Icon name="check" size={16} /> Use Selected Frame
                  </button>
                )}
              </div>
            </div>
          </div>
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
