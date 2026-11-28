"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { PrimaryButton, SecondaryButton, CATEGORIES, SKILL_OPTIONS } from "../../../components/ui";

const MAX_IMAGES = 3;
const MAX_BYTES = 8 * 1024 * 1024;
const DRAFT_KEY = "plinth-service-draft";

const DELIVERY_OPTIONS = [
  { label: "1 day", value: 1 },
  { label: "2 days", value: 2 },
  { label: "3 days", value: 3 },
  { label: "5 days", value: 5 },
  { label: "1 week", value: 7 },
  { label: "2 weeks", value: 14 },
  { label: "3 weeks", value: 21 },
  { label: "1 month", value: 30 },
];

const fieldCls = (err) =>
  `w-full h-11 px-4 rounded-[8px] border text-[14px] text-ink bg-surface focus:outline-none focus:border-accent transition-colors ${err ? "border-red-500" : "border-line"}`;
const areaCls = (err) =>
  `w-full px-4 py-3 rounded-[8px] border text-[14px] text-ink bg-surface resize-none focus:outline-none focus:border-accent transition-colors ${err ? "border-red-500" : "border-line"}`;

function FieldError({ msg }) {
  if (!msg) return null;
  return <p className="text-[12px] text-red-500 mt-1.5">{msg}</p>;
}

export default function NewServicePage() {
  const supabase = createClient();
  const router = useRouter();
  const [user, setUser] = useState(undefined);

  const [form, setForm] = useState({
    title: "",
    category: "3D Rendering",
    description: "",
    starting_price: "",
    delivery_days: 7,
    tags: [],
  });
  const [tagInput, setTagInput] = useState("");
  const [images, setImages] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [errors, setErrors] = useState({});
  const [posting, setPosting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setForm((f) => ({ ...f, ...parsed }));
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch (_) {}
  }, [form]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data?.user || null;
      setUser(u);
      if (u) {
        supabase
          .from("profiles")
          .select("account_type")
          .eq("id", u.id)
          .single()
          .then(({ data: p }) => {
            if (p?.account_type === "pending_onboarding") {
              router.push("/onboarding");
            }
          });
      }
    });
  }, []);

  const up = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: "" } : e));
  };

  function addTag(raw) {
    const tag = raw.trim().slice(0, 30);
    if (!tag || form.tags.includes(tag) || form.tags.length >= 8) return;
    up("tags", [...form.tags, tag]);
    setTagInput("");
  }

  function removeTag(tag) {
    up("tags", form.tags.filter((t) => t !== tag));
  }

  function processImages(files) {
    const list = Array.from(files || []);
    let msg = "";
    const valid = [];
    for (const f of list) {
      if (!f.type.startsWith("image/")) { msg = "Only image files allowed."; continue; }
      if (f.size > MAX_BYTES) { msg = "Each image must be under 8 MB."; continue; }
      valid.push(f);
    }
    const room = MAX_IMAGES - images.length;
    if (valid.length > room) msg = `You can add up to ${MAX_IMAGES} sample images.`;
    const accepted = valid.slice(0, Math.max(room, 0)).map((f) => ({ file: f, url: URL.createObjectURL(f) }));
    setImages((cur) => [...cur, ...accepted]);
    if (msg) setErrors((e) => ({ ...e, images: msg }));
  }

  function validate() {
    const e = {};
    if (!form.title.trim()) e.title = "Add a service title.";
    else if (form.title.trim().length < 10) e.title = "Title too short — be specific (at least 10 characters).";
    if (!form.description.trim()) e.description = "Describe what you offer.";
    else if (form.description.trim().length < 30) e.description = "Description too short (at least 30 characters).";
    const price = Number(form.starting_price);
    if (!price || price < 100) e.starting_price = "Enter a starting price (minimum ৳100).";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev) {
    ev.preventDefault();
    if (!user || posting) return;
    if (!validate()) return;
    setPosting(true);
    setSubmitError("");

    const uploadedPaths = [];
    for (let i = 0; i < images.length; i++) {
      const file = images[i].file;
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${user.id}/${Date.now()}-${i}-${safeName}`;
      const { error: upErr } = await supabase.storage
        .from("gig-images")
        .upload(path, file, { upsert: false });
      if (!upErr) {
        const { data: { publicUrl } } = supabase.storage.from("gig-images").getPublicUrl(path);
        uploadedPaths.push(publicUrl);
      }
    }

    const { data, error } = await supabase.from("gigs").insert({
      owner_id: user.id,
      title: form.title.trim(),
      category: form.category,
      description: form.description.trim(),
      starting_price: Number(form.starting_price),
      delivery_days: Number(form.delivery_days),
      tags: form.tags,
      sample_images: uploadedPaths,
      status: "active",
    }).select().single();

    if (error) {
      setPosting(false);
      setSubmitError(error.message);
      return;
    }

    try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
    setPosting(false);
    router.push(`/services/${data.id}`);
  }

  if (user === undefined) {
    return <div className="max-w-2xl mx-auto px-5 py-16 text-center text-inksoft">Checking your session…</div>;
  }
  if (user === null) {
    return (
      <div className="max-w-md mx-auto px-5 py-16 text-center space-y-4">
        <p className="text-[14.5px] text-inksoft">You need to be logged in to post a gig.</p>
        <PrimaryButton onClick={() => router.push("/login")}>Log in</PrimaryButton>
      </div>
    );
  }

  const descLen = form.description.trim().length;

  return (
    <div className="max-w-2xl mx-auto px-5 md:px-8 py-10">
      {/* Unified Post Type Switcher */}
      <div className="mb-7 grid grid-cols-2 gap-2 p-1.5 rounded-[12px] border border-line bg-paperdim">
        <Link
          href="/post"
          className="text-center py-2.5 px-3 rounded-[9px] text-inksoft hover:text-ink hover:bg-surface/60 transition-colors"
        >
          <div className="text-[13px] font-semibold">Collab in Projects</div>
          <div className="text-[11px] opacity-75">Post a task or project</div>
        </Link>
        <div className="text-center py-2.5 px-3 rounded-[9px] bg-ink text-paper shadow-sm">
          <div className="text-[13px] font-semibold">Offer a Gig</div>
          <div className="text-[11px] opacity-75">Showcase what you do</div>
        </div>
      </div>

      <div className="mb-8">
        <span className="font-mono text-[11.5px] uppercase tracking-wider text-accent font-semibold block mb-1.5">New Gig</span>
        <h1 className="font-display font-extrabold text-[26px] text-ink leading-tight">Post a gig</h1>
        <p className="text-[14px] text-inksoft mt-1.5">
          Showcase what you&apos;re good at. Your gig will appear in the feed and on your profile.
        </p>
      </div>

      <form onSubmit={submit} noValidate className="space-y-6">
        <div className="border border-line rounded-[14px] bg-surface p-6 space-y-5 shadow-sm">
          <div>
            <label htmlFor="service-title" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
              Gig title <span className="text-red-500">*</span>
            </label>
            <input
              id="service-title"
              value={form.title}
              onChange={(e) => up("title", e.target.value)}
              placeholder="e.g. Photorealistic 3D exterior architectural rendering"
              className={fieldCls(errors.title)}
              maxLength={120}
            />
            <div className="flex justify-between mt-1">
              <FieldError msg={errors.title} />
              <span className="text-[11px] text-inksoft ml-auto">{form.title.length}/120</span>
            </div>
          </div>

          <div>
            <label htmlFor="service-category" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">Category</label>
            <select
              id="service-category"
              value={form.category}
              onChange={(e) => up("category", e.target.value)}
              className={fieldCls(false)}
            >
              {CATEGORIES.filter((c) => c !== "All").map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>

        <div className="border border-line rounded-[14px] bg-surface p-6 shadow-sm">
          <h2 className="font-display font-semibold text-[15px] text-ink mb-4">Pricing & Delivery</h2>
          <div className="grid grid-cols-2 gap-5">
            <div>
              <label htmlFor="service-price" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
                Starting price (৳) <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-inksoft font-mono text-[14px]">৳</span>
                <input
                  id="service-price"
                  inputMode="numeric"
                  value={form.starting_price}
                  onChange={(e) => up("starting_price", e.target.value.replace(/\D/g, "").slice(0, 7))}
                  placeholder="2500"
                  className={`${fieldCls(errors.starting_price)} pl-8`}
                />
              </div>
              <FieldError msg={errors.starting_price} />
            </div>
            <div>
              <label htmlFor="service-delivery" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">Delivery time</label>
              <select
                id="service-delivery"
                value={form.delivery_days}
                onChange={(e) => up("delivery_days", Number(e.target.value))}
                className={fieldCls(false)}
              >
                {DELIVERY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="border border-line rounded-[14px] bg-surface p-6 shadow-sm">
          <h2 className="font-display font-semibold text-[15px] text-ink mb-4">Description</h2>
          <label htmlFor="service-desc" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
            What&apos;s included? Walk clients through your process. <span className="text-red-500">*</span>
          </label>
          <textarea
            id="service-desc"
            value={form.description}
            onChange={(e) => up("description", e.target.value)}
            rows={5}
            placeholder={"Describe your service clearly:\n• What you'll deliver\n• Your process / workflow\n• What the client needs to provide"}
            className={areaCls(errors.description)}
          />
          <div className="flex justify-between mt-1">
            <FieldError msg={errors.description} />
            <span className={`text-[11px] ml-auto ${descLen < 30 ? "text-inksoft" : "text-accent"}`}>
              {descLen} chars {descLen < 30 ? `(${30 - descLen} more to go)` : "✓"}
            </span>
          </div>
        </div>

        <div className="border border-line rounded-[14px] bg-surface p-6 shadow-sm">
          <h2 className="font-display font-semibold text-[15px] text-ink mb-1.5">Skills & Tags</h2>
          <p className="text-[12.5px] text-inksoft mb-4">Up to 8 tags. Add skills or tools you use (e.g. Lumion, Rhino).</p>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {SKILL_OPTIONS.slice(0, 12).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => addTag(s)}
                disabled={form.tags.includes(s) || form.tags.length >= 8}
                className={`text-[11.5px] px-2.5 py-1 rounded-[6px] border transition-colors ${
                  form.tags.includes(s)
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-line text-inksoft hover:border-accent hover:text-ink disabled:opacity-30"
                }`}
              >
                {form.tags.includes(s) ? "✓ " : "+ "}{s}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(tagInput); } }}
              placeholder="Custom tag… (press Enter)"
              className={`${fieldCls(false)} flex-1`}
              maxLength={30}
              disabled={form.tags.length >= 8}
            />
            <button
              type="button"
              onClick={() => addTag(tagInput)}
              disabled={!tagInput.trim() || form.tags.length >= 8}
              className="px-4 h-11 rounded-[8px] border border-line text-[13px] text-inksoft hover:border-accent hover:text-ink transition-colors disabled:opacity-30"
            >
              Add
            </button>
          </div>

          {form.tags.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {form.tags.map((t) => (
                <span key={t} className="inline-flex items-center gap-1.5 text-[12px] font-mono px-2.5 py-1 rounded-[6px] border border-accent/30 bg-accent/10 text-accent">
                  {t}
                  <button type="button" onClick={() => removeTag(t)} className="text-accent/60 hover:text-red-500 transition-colors" aria-label={`Remove ${t}`}>✕</button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="border border-line rounded-[14px] bg-surface p-6 shadow-sm">
          <h2 className="font-display font-semibold text-[15px] text-ink mb-1.5">Sample Work</h2>
          <p className="text-[12.5px] text-inksoft mb-4">Upload up to {MAX_IMAGES} images to showcase your work. First image is the cover.</p>

          <div className="grid grid-cols-3 gap-3">
            {images.map((img, i) => (
              <div key={img.url} className="relative aspect-[4/3] rounded-[8px] overflow-hidden border border-line group">
                <img src={img.url} alt={`Sample ${i + 1}`} className="w-full h-full object-cover" />
                {i === 0 && (
                  <span className="absolute bottom-1.5 left-1.5 text-[10px] font-medium bg-black/80 text-white px-1.5 py-0.5 rounded-[4px]">Cover</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(img.url);
                    setImages((cur) => cur.filter((_, j) => j !== i));
                  }}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white text-[12px] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label={`Remove image ${i + 1}`}
                >✕</button>
              </div>
            ))}
            {images.length < MAX_IMAGES && (
              <label
                htmlFor="service-images"
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => { e.preventDefault(); setIsDragging(false); processImages(e.dataTransfer.files); }}
                className={`aspect-[4/3] rounded-[8px] border-2 border-dashed flex flex-col items-center justify-center text-[12px] cursor-pointer transition-all ${
                  isDragging ? "border-accent bg-accent/10 text-accent" : "border-line text-inksoft hover:border-accent hover:text-ink"
                }`}
              >
                <span className="text-[22px] leading-none">+</span>
                <span className="mt-1">{isDragging ? "Drop here" : "Add image"}</span>
              </label>
            )}
          </div>
          <input id="service-images" type="file" accept="image/*" multiple className="hidden" onChange={(e) => { processImages(e.target.files); e.target.value = ""; }} />
          {errors.images && <p className="text-[12px] text-red-500 mt-2">{errors.images}</p>}
          <p className="text-[11.5px] text-inksoft mt-2">{images.length}/{MAX_IMAGES} added.</p>
        </div>

        {submitError && <p className="text-[13px] text-red-500">{submitError}</p>}

        <div className="flex gap-3">
          <PrimaryButton type="submit" disabled={posting} className="flex-1">
            {posting ? "Publishing…" : "Publish Gig"}
          </PrimaryButton>
          <SecondaryButton onClick={() => router.back()}>Cancel</SecondaryButton>
        </div>

        <p className="text-[11.5px] text-inksoft text-center">
          Your gig will be visible in the feed and on your profile immediately after publishing.
        </p>
      </form>
    </div>
  );
}
