"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "../lib/supabase/client";
import { checkIsAdmin } from "../lib/admin";

const TABS = [
  { href: "/admin/overview", label: "Overview" },
  { href: "/admin/verifications", label: "Verifications" },
  { href: "/admin/firms", label: "Firms" },
  { href: "/admin/payments", label: "Payments" },
  { href: "/admin/withdrawals", label: "Withdrawals" },
  { href: "/admin/balances", label: "Balances" },
  { href: "/admin/disputes", label: "Disputes" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/feedback", label: "Helpline & Feedback" },
  { href: "/admin/hidden", label: "Hidden projects" },
  { href: "/admin/reviews", label: "Reviews" },
  { href: "/admin/votes", label: "Votes" },
  { href: "/admin/announcements", label: "Announcements" },
  { href: "/admin/audit", label: "Audit log" },
];
export default function AdminTabs() {
  const supabase = createClient();
  const pathname = usePathname();
  const [ok, setOk] = useState(false);

  useEffect(() => {
    checkIsAdmin(supabase).then((allowed) => setOk(allowed));
  }, []);

  if (!ok) return null;

  return (
    <div className="border-b border-line">
      <div className="max-w-4xl mx-auto px-5 md:px-8 pt-6 pb-4 flex gap-2 flex-wrap">
        {TABS.map((t) => {
          const active = pathname && pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`text-[13px] px-3.5 py-1.5 rounded-[4px] border ${active ? "bg-ink text-paper border-ink" : "border-line text-inksoft hover:text-ink hover:border-ink"}`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}