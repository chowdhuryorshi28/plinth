import Link from "next/link";

export const metadata = {
  title: "Terms & Conditions — Plinth",
  description:
    "Terms and Conditions governing the use of Plinth, Bangladesh's architecture portfolio, collaboration, and escrow marketplace.",
};

const LAST_UPDATED = "December 4, 2026";

const SECTIONS = [
  {
    id: "acceptance",
    title: "1. Acceptance of Terms",
    body: [
      "Welcome to Plinth. By creating an account, browsing projects or gigs, uploading portfolio work, or entering into a transaction on Plinth (the \"Platform\"), you agree to be bound by these Terms & Conditions (\"Terms\"). If you do not agree to these Terms, please do not use the Platform.",
      "Plinth is built for Bangladeshi architects, architecture students, design studios/firms, and clients seeking architectural or design services. These Terms apply to all visitors, registered Agents, Students, Verified Firms, and Clients.",
    ],
  },
  {
    id: "accounts-verification",
    title: "2. Accounts, Agent IDs & Identity Verification",
    body: [
      "Upon registration, every member is assigned a permanent, unique Agent ID. You are responsible for providing accurate information and keeping your login credentials secure.",
      "Identity Verification (NID / Student ID / Firm Verification): To maintain accountability and prevent fraud, Plinth requires National ID (NID) or Student ID verification for ongoing marketplace activity. New accounts receive one (1) free project post and one (1) free deal before ID verification becomes mandatory.",
      "Firms applying for Verified Firm status and access to Firm Talent Radar must submit accurate company details and authorized contact information. Plinth reserves the right to suspend or revoke verification if false or misleading information is provided.",
    ],
  },
  {
    id: "marketplace-deals",
    title: "3. Projects, Gigs & Direct Deal Negotiation",
    body: [
      "Plinth provides a two-sided marketplace where Clients and Firms can post Collab Projects, and Architects or Students can publish Gigs showcasing their services and starting rates.",
      "All project scoping, file sharing (such as CAD, Rhino, or Revit files), custom offers, and counter-offers must be documented inside Plinth's direct messaging system. Agreements made outside the Platform are not covered by Plinth's escrow protection or dispute mediation.",
      "When an offer or custom deal is accepted, both parties commit to the agreed scope, budget (in BDT), and delivery timeline.",
    ],
  },
  {
    id: "escrow-fees",
    title: "4. Escrow Payments, Platform Fee & Withdrawals",
    body: [
      "Escrow Protection: Once a deal is accepted, the Client funds the full agreed amount into Plinth Escrow via bKash (or other supported local payment methods) before work begins. Funds remain securely held by Plinth until the Client approves the final deliverables.",
      "7% Platform Fee (0% First Deal Offer): Plinth charges a flat 7% platform service fee on completed escrow deals. As an introductory offer, your first deal has 0% platform fee (100% payout); after the first project, the standard 7% fee applies.",
      "Withdrawals: Released earnings appear in your Plinth Wallet. Withdrawal requests to your verified bKash number are reviewed and processed within 24 hours, subject to minimum withdrawal limits and fraud checks.",
      "Anti-Circumvention: Users may not solicit or accept off-platform payments for deals initiated on Plinth to bypass the 7% platform fee or escrow system. Violations may result in account suspension.",
    ],
  },
  {
    id: "portfolio-showcase",
    title: "5. Portfolio Sharing, Showcase & Talent Radar",
    body: [
      "Plinth enables architects and students to upload and share architectural portfolios in the public Showcase, organized by category and university.",
      "Originality & Copyright: You retain ownership of all architectural drawings, 3D renders, models, and portfolio items you upload. By publishing work to Plinth, you represent that the work is your own original creation (or that you have full permission to display it) and grant Plinth a non-exclusive, worldwide license to display it on the Platform, including in the Showcase, Hall of Fame, and Firm Talent Radar.",
      "Community Voting: Showcase votes must be genuine. Automated voting, vote manipulation, or using multiple accounts to inflate rankings is strictly prohibited and will result in disqualification and account action.",
    ],
  },
  {
    id: "deliverables-ip",
    title: "6. Project Deliverables & Intellectual Property",
    body: [
      "Unless otherwise agreed in writing inside the deal chat, full commercial usage rights to final approved deliverables transfer from the creator/talent to the Client only after the Client approves the delivery and escrow funds are released.",
      "Until payment is released, the creator retains ownership of all draft and final files. Clients may not use watermarked, preview, or unapproved deliverables commercially prior to escrow release.",
    ],
  },
  {
    id: "disputes",
    title: "7. Cancellations & Dispute Resolution",
    body: [
      "If a disagreement arises regarding deliverable quality, missed deadlines, or scope changes, either party may click \"Dispute\" inside the active deal to pause the escrow timer.",
      "Plinth's admin mediation team will review the deal terms, chat logs, shared files, and submitted deliverables to reach a fair resolution—which may include a full refund, partial split, or full release to the creator. Plinth's mediation decision on escrow funds is final.",
    ],
  },
  {
    id: "prohibited-conduct",
    title: "8. Prohibited Conduct",
    body: [
      "You agree not to: (a) upload plagiarized architectural work or infringe third-party copyrights; (b) harass, threaten, or discriminate against other members; (c) post spam, misleading budgets, or fake job offers; (d) attempt to bypass NID/firm verification or platform security; or (e) use the Platform for any unlawful purpose.",
      "Plinth reserves the right to hide listings, remove portfolio items, or suspend/terminate accounts that violate these Terms.",
    ],
  },
  {
    id: "limitation-liability",
    title: "9. Disclaimer & Limitation of Liability",
    body: [
      "Plinth acts as a digital marketplace, portfolio platform, and escrow intermediary. We do not guarantee the architectural, structural, or regulatory compliance of any design deliverable, nor do we act as an employer or engineering/architectural licensing body.",
      "Clients and firms are responsible for verifying local building codes (such as BNBC/RAJUK requirements) and obtaining licensed sign-off where legally required before construction.",
      "To the maximum extent permitted by law, Plinth's total liability for any claim arising out of a transaction on the Platform shall not exceed the platform fee retained by Plinth for that specific transaction.",
    ],
  },
  {
    id: "governing-law",
    title: "10. Governing Law & Contact",
    body: [
      "These Terms are governed by and construed in accordance with the laws of the People's Republic of Bangladesh. Any disputes that cannot be resolved through Plinth mediation shall be subject to the exclusive jurisdiction of the courts of Dhaka, Bangladesh.",
      "If you have questions about these Terms, escrow, or verification, contact our support desk via the Helpline & Feedback page or call 01840150075 (9:00 AM – 11:00 PM BST).",
    ],
  },
];

export default function TermsPage() {
  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-12">
      {/* Header */}
      <div className="border-b border-line pb-8 mb-8">
        <span className="font-mono text-[11.5px] uppercase tracking-wider text-accent font-semibold block mb-2">
          Legal &amp; Platform Rules
        </span>
        <h1 className="font-display font-bold text-[30px] sm:text-[36px] text-ink leading-tight">
          Terms &amp; Conditions
        </h1>
        <p className="mt-2.5 text-[14.5px] text-inksoft leading-relaxed max-w-2xl">
          Clear, fair rules governing portfolio sharing, project collaborations, bKash escrow, and identity verification on Plinth.
        </p>
        <p className="mt-3 font-mono text-[12px] text-inksoft">
          Last updated: {LAST_UPDATED}
        </p>
      </div>

      {/* Key Highlights Summary Card */}
      <div className="mb-10 rounded-[14px] border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display font-semibold text-[15px] text-ink mb-3">
          Quick Summary of Key Terms
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] text-inksoft">
          <div className="p-3 rounded-[8px] bg-paperdim border border-line/60">
            <span className="font-semibold text-ink block mb-0.5">7% Platform Fee (0% 1st Deal)</span>
            Free to join, browse, and showcase. 0% fee on your first deal, then 7% on completed escrow deals.
          </div>
          <div className="p-3 rounded-[8px] bg-paperdim border border-line/60">
            <span className="font-semibold text-ink block mb-0.5">bKash Escrow Protection</span>
            Clients fund escrow upfront; funds release to the creator&apos;s wallet upon approval.
          </div>
          <div className="p-3 rounded-[8px] bg-paperdim border border-line/60">
            <span className="font-semibold text-ink block mb-0.5">NID / Student Verification</span>
            1 free project post &amp; 1 free deal before mandatory ID verification.
          </div>
          <div className="p-3 rounded-[8px] bg-paperdim border border-line/60">
            <span className="font-semibold text-ink block mb-0.5">Portfolio Ownership</span>
            You own your uploaded Showcase work; uploaded items must be your own original creations.
          </div>
        </div>
      </div>

      {/* Table of Contents */}
      <nav aria-label="Terms sections" className="mb-10 p-4 rounded-[12px] border border-line bg-paperdim/60">
        <p className="font-mono text-[11px] uppercase tracking-wider text-inksoft mb-2.5">
          Contents
        </p>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[13px]">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className="text-inksoft hover:text-accent transition-colors"
              >
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {/* Sections */}
      <div className="space-y-9">
        {SECTIONS.map((section) => (
          <section key={section.id} id={section.id} className="scroll-mt-24">
            <h2 className="font-display font-bold text-[19px] text-ink mb-3">
              {section.title}
            </h2>
            <div className="space-y-3 text-[14.5px] text-inksoft leading-relaxed">
              {section.body.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Footer CTA */}
      <div className="mt-12 pt-8 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-[13.5px] text-inksoft">
          Have a question about a deal, escrow, or these terms?
        </p>
        <div className="flex items-center gap-3">
          <Link
            href="/helpline"
            className="px-4 py-2 rounded-[8px] border border-accent/40 text-accent bg-accent/10 hover:bg-accent/15 text-[13px] font-medium transition-colors"
          >
            Contact Helpline
          </Link>
          <Link
            href="/"
            className="px-4 py-2 rounded-[8px] border border-line bg-paperdim hover:text-ink text-inksoft text-[13px] font-medium transition-colors"
          >
            Back to Plinth
          </Link>
        </div>
      </div>
    </div>
  );
}
