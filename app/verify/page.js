"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function VerificationPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/profile#nid-verification-section");
  }, [router]);

  return (
    <div className="max-w-md mx-auto px-5 py-24 text-center space-y-3">
      <div className="w-8 h-8 mx-auto border-2 border-accent border-t-transparent rounded-full animate-spin" />
      <p className="text-[13.5px] text-inksoft">
        Redirecting to Identity Verification in your Profile…
      </p>
    </div>
  );
}
