"use client";
import { useEffect, useRef, useState } from "react";
import { PORTFOLIO_CATEGORIES, MAX_PORTFOLIOS, MAX_PAGES, getPages, storageUrl } from "../lib/portfolio";
import PortfolioViewer from "./PortfolioViewer";
import { Icon, btnPrimary, btnGhost, btnText } from "./ProfileIcons";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MIN_WIDTH = 1600;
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
  if (!blob) throw new Error("Could not process one of the images.");
  return blob;
}

const emptyDraft = () => ({
  id: null, title: "", category: PORTFOLIO_CATEGORIES[0], projectDate: "", description: "", pages: [],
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
    if (onChange) onChange(list.filter((it) => getPages(it).length > 0).length);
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
    const pages = getPages(item).map((p, i) => ({
      key: "old-" + i + "-" + p.path, path: p.path, thumb: p.thumb, preview: storageUrl(supabase, p.thumb),
    }));
    originalPaths.current = getPages(item).flatMap((p) => [p.path, p.thumb]);
    setDraft({
      id: item.id,
      title: item.title || "",
      category: item.category || PORTFOLIO_CATEGORIES[0],
      projectDate: item.project_date || "",
      description: item.description || "",
      pages,
    });
  }

  function cancelDraft() {
    if (draft) draft.pages.forEach((p) => p.file && URL.revokeObjectURL(p.preview));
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
        accepted.push({ key: "new-" + Date.now() + "-" + accepted.length + "-" + file.name, file, preview: URL.createObjectURL(file) });
      } catch (err) {
        messages.push(file.name + ": this image can't be read. Export it as JPG or PNG.");
      }
    }
    if (accepted.length) setDraft((d) => ({ ...d, pages: [...d.pages, ...accepted] }));
    if (messages.length) setError(messages.slice(0, 3).join(" "));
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
      // not critical: the files simply stay in storage
    }
  }

  async function save() {
    if (!draft || saving) return;
    setError("");
    const title = draft.title.trim();
    if (title.length < 2) { setError("Give your portfolio a title."); return; }
    if (draft.pages.length === 0) { setError("Add at least one page."); return; }

    const itemId = draft.id || crypto.randomUUID();
    const paths = [];
    const thumbs = [];
    try {
      for (let i = 0; i < draft.pages.length; i++) {
        const page = draft.pages[i];
        if (page.file) {
          setSaving("Uploading page " + (i + 1) + " of " + draft.pages.length + "\u2026");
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

      setSaving("Saving\u2026");
      const row = {
        title,
        category: draft.category,
        project_date: draft.projectDate || null,
        description: draft.description.trim(),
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
    }
    setSaving("");
  }

  async function remove(item) {
    if (!window.confirm("Delete \u201C" + (item.title || "this portfolio") + "\u201D? This cannot be undone.")) return;
    setError("");
    const { error: deleteError } = await supabase.from("portfolio_items").delete().eq("id", item.id);
    if (deleteError) { setError(deleteError.message); return; }
    await removeFromStorage(getPages(item).flatMap((p) => [p.path, p.thumb]));
    setNotice("Portfolio deleted.");
    await load();
  }

  const atLimit = items.length >= MAX_PORTFOLIOS;

  if (loading) return <section className="border border-line rounded-[14px] bg-surface p-6 text-[13.5px] text-inksoft">Loading portfolios&hellip;</section>;

  return (
    <section className="border border-line rounded-[14px] bg-surface p-6 md:p-7">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
        <div>
          <h2 className="font-display font-extrabold text-[22px] text-ink">Portfolio</h2>
          <p className="text-[13px] text-inksoft mt-1">{items.length} of {MAX_PORTFOLIOS} portfolios used</p>
        </div>
        {!draft && (
          <button type="button" onClick={startNew} disabled={atLimit} className={btnPrimary}>
            New portfolio <Icon name="plus" size={16} />
          </button>
        )}
      </div>

      {atLimit && !draft && <p className="text-[12.5px] text-inksoft mb-4">You have reached the limit of {MAX_PORTFOLIOS}. Delete one to add another.</p>}
      {notice && !draft && (
        <p className="flex items-center gap-2 text-[13px] text-accent mb-4">
          <span className="w-5 h-5 rounded-full bg-accent text-white flex items-center justify-center"><Icon name="check" size={12} /></span>
          {notice}
        </p>
      )}
      {error && !draft && <p className="text-[12.5px] text-red-500 mb-4">{error}</p>}

      {draft && (
        <div className="rounded-[12px] border border-line bg-paperdim/40 p-5 space-y-4 mb-6">
          <h3 className="font-display font-bold text-[15px] text-ink">{draft.id ? "Edit portfolio" : "New portfolio"}</h3>

          <div>
            <label htmlFor="pfTitle" className="text-[12px] text-inksoft block mb-1">Title</label>
            <input id="pfTitle" name="pfTitle" autoComplete="off" value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value.slice(0, 80) })}
              className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pfCategory" className="text-[12px] text-inksoft block mb-1">Category</label>
              <select id="pfCategory" name="pfCategory" value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper">
                {(PORTFOLIO_CATEGORIES.includes(draft.category) ? PORTFOLIO_CATEGORIES : [draft.category, ...PORTFOLIO_CATEGORIES]).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="pfDate" className="text-[12px] text-inksoft block mb-1">Project date (optional)</label>
              <input id="pfDate" name="pfDate" type="date" value={draft.projectDate}
                onChange={(e) => setDraft({ ...draft, projectDate: e.target.value })}
                className="w-full h-10 px-3 rounded-[8px] border border-line text-[13.5px] text-ink bg-paper" />
            </div>
          </div>

          <div>
            <label htmlFor="pfDesc" className="text-[12px] text-inksoft block mb-1">About this project ({draft.description.length}/600)</label>
            <textarea id="pfDesc" name="pfDesc" rows={3} value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value.slice(0, 600) })}
              className="w-full px-3 py-2 rounded-[8px] border border-line text-[13.5px] text-ink resize-none bg-paper" />
          </div>

          <div>
            <div className="text-[12px] text-inksoft mb-2">
                     Pages ({draft.pages.length}/{MAX_PAGES}). Landscape images of any size work. A3 (420 &times; 297 mm) is suggested. Large pages are resized to {FULL_WIDTH} px wide.
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {draft.pages.map((p, i) => (
                <div key={p.key} className="border border-line rounded-[8px] overflow-hidden bg-paperdim">
                  <div className="relative aspect-[420/297]">
                    <img src={p.preview} alt={"Page " + (i + 1)} className="w-full h-full object-cover" />
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10.5px] font-mono">{i + 1}</span>
                    <button type="button" onClick={() => removePage(i)} aria-label={"Remove page " + (i + 1)}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white text-[12px] flex items-center justify-center">
                      &#10005;
                    </button>
                  </div>
                  <div className="flex items-center justify-between px-2 py-1.5">
                    <button type="button" disabled={i === 0} onClick={() => movePage(i, -1)} aria-label="Move earlier"
                      className="text-[13px] text-inksoft hover:text-ink disabled:opacity-30 px-1">&larr;</button>
                    <button type="button" disabled={i === draft.pages.length - 1} onClick={() => movePage(i, 1)} aria-label="Move later"
                      className="text-[13px] text-inksoft hover:text-ink disabled:opacity-30 px-1">&rarr;</button>
                  </div>
                </div>
              ))}
              {draft.pages.length < MAX_PAGES && (
                <label htmlFor="pfFiles"
                  className="aspect-[420/297] rounded-[8px] border border-dashed border-line flex flex-col items-center justify-center text-[12px] text-inksoft cursor-pointer hover:border-accent hover:text-ink">
                  <Icon name="plus" size={20} />
                  <span className="mt-1">Add pages</span>
                </label>
              )}
            </div>
            <input id="pfFiles" name="pfFiles" type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={addFiles} />
          </div>

          {error && <p className="text-[12.5px] text-red-500">{error}</p>}
          {saving && <p className="text-[12.5px] text-accent">{saving}</p>}

          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={!!saving} className={btnPrimary}>
              <Icon name="check" size={16} /> {saving ? "Please wait\u2026" : "Save portfolio"}
            </button>
            <button type="button" onClick={cancelDraft} disabled={!!saving} className={btnGhost}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {items.length === 0 && !draft ? (
        <div className="rounded-[12px] border border-dashed border-line py-12 text-center text-[13.5px] text-inksoft">
          No portfolio yet. Add your first one so firms can see your work.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const pages = getPages(item);
            const cover = pages[0] ? storageUrl(supabase, pages[0].thumb) : "";
            const isFeatured = featuredId === item.id;
            return (
              <div key={item.id} className={`border rounded-[12px] bg-paper overflow-hidden ${isFeatured ? "border-accent ring-1 ring-accent" : "border-line"}`}>
                <button type="button" onClick={() => setViewing(item)} className="block w-full text-left" aria-label={"View " + item.title}>
                  <div className="relative aspect-[420/297] bg-paperdim">
                    {cover && <img src={cover} alt={item.title} loading="lazy" className="w-full h-full object-cover" />}
                    <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-full bg-black/65 text-white text-[11px] font-mono">
                      {pages.length} {pages.length === 1 ? "page" : "pages"}
                    </span>
                    {isFeatured && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-[4px] bg-accent text-white text-[11px] font-medium tracking-wide">
                        Featured
                      </span>
                    )}
                  </div>
                </button>
                <div className="p-4">
                  <h3 className="font-display font-bold text-[15px] text-ink break-words">{item.title}</h3>
                  {item.category && <p className="text-[12.5px] text-inksoft mt-0.5">{item.category}</p>}
                  <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-line flex-wrap">
                    <div className="flex items-center gap-3">
                      <button type="button" onClick={() => setViewing(item)} className={btnText + " !text-accent hover:!text-ink"}>
                        <Icon name="eye" size={15} /> View
                      </button>
                      <button type="button" onClick={() => startEdit(item)} disabled={!!draft} className={btnText}>
                        <Icon name="pencil" size={15} /> Edit
                      </button>
                      <button type="button" onClick={() => remove(item)} disabled={!!draft} className={btnText + " hover:!text-red-500"}>
                        <Icon name="trash" size={15} /> Delete
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleFeatured(item.id)}
                      disabled={!!draft}
                      className={`text-[12px] font-medium px-2.5 py-1 rounded-[4px] transition-colors border ${
                        isFeatured
                          ? "bg-accent/10 border-accent text-accent hover:bg-accent/20"
                          : "border-line text-inksoft hover:text-ink hover:border-ink"
                      }`}
                    >
                      {isFeatured ? "Featured" : "Feature this"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewing && <PortfolioViewer item={viewing} owner={{ id: userId, name: ownerName }} supabase={supabase} onClose={() => setViewing(null)} />}
    </section>
  );
}