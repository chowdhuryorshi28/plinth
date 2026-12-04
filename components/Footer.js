"use client";
import { usePathname } from "next/navigation";

export default function Footer() {
  const pathname = usePathname();
  if (pathname?.startsWith("/messages")) return null;

  return (
    <footer className="border-t border-line mt-16 pb-24 md:pb-8">
      <div className="max-w-7xl mx-auto px-5 md:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
        <span className="text-[12.5px] text-inksoft">
          © {new Date().getFullYear()} Plinth. All rights reserved.
        </span>
        <div className="flex items-center gap-5 text-[13px] text-inksoft flex-wrap justify-center">
          <a href="/" className="hover:text-ink">Browse</a>
          <a href="/post" className="hover:text-ink">Post a project</a>
          <a href="/terms" className="hover:text-ink">Terms &amp; Conditions</a>
          <a href="/helpline" className="hover:text-accent font-medium flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
              <path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" />
            </svg>
            Helpline &amp; Feedback
          </a>
        </div>
      </div>
    </footer>
  );
}