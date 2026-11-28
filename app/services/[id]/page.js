"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../../lib/supabase/client";
import { Avatar, initials, IconStar, money, PrimaryButton } from "../../../components/ui";
import { startOrOpenThread } from "../../../lib/chat";

const DELIVERY_LABEL = (days) => {
  if (days === 1) return "1 day";
  if (days < 7) return `${days} days`;
  if (days === 7) return "1 week";
  if (days === 14) return "2 weeks";
  if (days === 21) return "3 weeks";
  if (days >= 30) return "1 month";
  return `${days} days`;
};

export default function ServiceDetailPage({ params }) {
  const supabase = createClient();
  const router = useRouter();
  const { id } = params;

  const [service, setService] = useState(null);
  const [owner, setOwner] = useState(null);
  const [user, setUser] = useState(null);
  const [coverIdx, setCoverIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [contacting, setContacting] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const { data: svcData } = await supabase
        .from("gigs")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (!svcData) { setLoading(false); return; }
      setService(svcData);

      const { data: ownerData } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url, bio, rating_sum, rating_count, completed_count, verification_status")
        .eq("id", svcData.owner_id)
        .maybeSingle();
      setOwner(ownerData);
      setLoading(false);
    }
    load();
  }, [id]);

  async function handleMessage() {
    if (!user) { router.push("/login"); return; }
    if (user.id === service.owner_id) return;
    setContacting(true);

    const threadId = await startOrOpenThread(supabase, {
      currentUserId: user.id,
      otherUserId: service.owner_id,
      project: null,
    });

    if (threadId) {
      await supabase.from("messages").insert({
        thread_id: threadId,
        sender_id: user.id,
        content: `Hi! I'm interested in your service: "${service.title}" (starting at ${money(service.starting_price)}).`,
      });
      setContacting(false);
      router.push(`/messages/${threadId}`);
    } else {
      setContacting(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm("Remove this service from your profile and the feed?")) return;
    await supabase.from("gigs").update({ status: "deleted" }).eq("id", service.id).eq("owner_id", user.id);
    router.push("/?feed=services");
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-5 md:px-8 py-16 animate-pulse space-y-4">
        <div className="h-8 w-2/3 bg-paperdim rounded" />
        <div className="h-[300px] bg-paperdim rounded-[14px]" />
      </div>
    );
  }

  if (!service) {
    return (
      <div className="max-w-2xl mx-auto px-5 py-20 text-center">
        <p className="text-inksoft text-[14px]">Gig not found.</p>
        <Link href="/?feed=services" className="text-accent text-[13px] underline mt-3 block">Browse all gigs</Link>
      </div>
    );
  }

  const rating = owner?.rating_count ? (owner.rating_sum / owner.rating_count).toFixed(1) : null;
  const isOwn = user?.id === service.owner_id;

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-10">
      <div className="mb-4">
        <Link href="/?feed=services" className="text-[12.5px] text-inksoft hover:text-ink transition-colors">← Back to Gigs</Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-8">
        <div className="space-y-6">
          <div>
            <span className="text-[11px] font-mono uppercase tracking-wider text-accent border border-accent/30 bg-accent/10 px-2.5 py-1 rounded-full">
              {service.category}
            </span>
            <h1 className="font-display font-extrabold text-[24px] sm:text-[28px] text-ink mt-3 leading-tight">{service.title}</h1>
          </div>

          {service.sample_images?.length > 0 && (
            <div className="border border-line rounded-[14px] overflow-hidden">
              <div className="relative h-[260px] sm:h-[340px] bg-paperdim">
                <img
                  src={service.sample_images[coverIdx]}
                  alt={`Sample ${coverIdx + 1}`}
                  className="w-full h-full object-cover"
                />
                {service.sample_images.length > 1 && (
                  <>
                    {coverIdx > 0 && (
                      <button
                        onClick={() => setCoverIdx((i) => i - 1)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                      >‹</button>
                    )}
                    {coverIdx < service.sample_images.length - 1 && (
                      <button
                        onClick={() => setCoverIdx((i) => i + 1)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                      >›</button>
                    )}
                    <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">
                      {service.sample_images.map((_, i) => (
                        <button key={i} onClick={() => setCoverIdx(i)}
                          className={`h-1.5 rounded-full transition-all ${i === coverIdx ? "w-5 bg-white" : "w-1.5 bg-white/40"}`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
              {service.sample_images.length > 1 && (
                <div className="flex gap-2 p-3 border-t border-line overflow-x-auto no-scrollbar">
                  {service.sample_images.map((url, i) => (
                    <button key={url} onClick={() => setCoverIdx(i)}
                      className={`shrink-0 w-14 h-14 rounded-[6px] overflow-hidden border-2 transition-colors ${i === coverIdx ? "border-accent" : "border-transparent"}`}
                    >
                      <img src={url} alt={`Thumbnail ${i + 1}`} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="border border-line rounded-[14px] bg-surface p-6">
            <h2 className="font-display font-semibold text-[16px] text-ink mb-3">About this gig</h2>
            <p className="text-[14px] text-ink leading-relaxed whitespace-pre-wrap">{service.description}</p>
          </div>

          {service.tags?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {service.tags.map((t) => (
                <span key={t} className="text-[11.5px] font-mono px-2.5 py-1 rounded-[6px] border border-line text-inksoft bg-paperdim">{t}</span>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="border border-line rounded-[14px] bg-surface p-5 shadow-sm sticky top-20">
            <div className="flex items-baseline gap-1.5 mb-1">
              <span className="font-mono text-[11px] text-inksoft uppercase tracking-wide">Starting at</span>
            </div>
            <div className="font-display font-extrabold text-[32px] text-ink">{money(service.starting_price)}</div>
            <div className="flex items-center gap-1.5 mt-2 text-[13px] text-inksoft">
              <span>Delivery in {DELIVERY_LABEL(service.delivery_days)}</span>
            </div>

            <div className="mt-5 space-y-2.5">
              {isOwn ? (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="block w-full text-center border border-red-500/40 text-red-500 hover:bg-red-500/10 font-medium text-[14px] px-5 py-2.5 rounded-[8px] transition-colors"
                >
                  Remove Gig
                </button>
              ) : (
                <PrimaryButton className="w-full" onClick={handleMessage} disabled={contacting}>
                  {contacting ? "Opening chat…" : "Direct Message"}
                </PrimaryButton>
              )}
            </div>
          </div>

          {owner && (
            <div className="border border-line rounded-[14px] bg-surface p-5">
              <h3 className="text-[12.5px] font-medium text-inksoft mb-3">Offered by</h3>
              <Link href={`/agents/${owner.id}`} className="flex items-center gap-3 hover:opacity-80 transition-opacity">
                <Avatar
                  tag={initials(owner.display_name)}
                  src={owner.avatar_url}
                  size={44}
                />
                <div>
                  <div className="font-display font-semibold text-[14px] text-ink">{owner.display_name}</div>
                  {rating && (
                    <div className="flex items-center gap-1 mt-0.5">
                      <IconStar size={12} />
                      <span className="text-[12px] text-inksoft">{rating} ({owner.rating_count})</span>
                    </div>
                  )}
                </div>
              </Link>
              {owner.bio && (
                <p className="text-[13px] text-inksoft mt-3 leading-relaxed line-clamp-3">{owner.bio}</p>
              )}
              {owner.completed_count > 0 && (
                <p className="text-[12px] text-inksoft mt-2">{owner.completed_count} projects completed</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
