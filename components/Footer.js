"use client";
import { usePathname } from "next/navigation";

export default function Footer() {
  const pathname = usePathname();
  if (pathname?.startsWith("/messages")) return null;

  return (
    <footer className="border-t border-line mt-16">
      <div className="max-w-7xl mx-auto px-5 md:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
        <span className="text-[12.5px] text-inksoft">
          © {new Date().getFullYear()} Plinth. Designed &amp; built by <strong className="text-ink">p._.orshi</strong>.
        </span>
        <div className="flex items-center gap-5 text-[13px] text-inksoft flex-wrap justify-center">
          <a href="/" className="hover:text-ink">Browse</a>
          <a href="/post" className="hover:text-ink">Post a project</a>
          <a href="/helpline" className="hover:text-accent font-medium flex items-center gap-1">
            <span>🎧</span> Helpline &amp; Feedback
          </a>
        </div>
      </div>
    </footer>
  );
}