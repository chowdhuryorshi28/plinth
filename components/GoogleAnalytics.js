"use client";
import { useEffect } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { GA_MEASUREMENT_ID, trackEvent } from "../lib/analytics";

function compactLabel(value, maxLen = 60) {
  if (!value) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, maxLen);
}

export default function GoogleAnalytics() {
  const pathname = usePathname();

  // Track client-side route transitions
  useEffect(() => {
    if (!GA_MEASUREMENT_ID || typeof window === "undefined" || typeof window.gtag !== "function") {
      return;
    }
    window.gtag("config", GA_MEASUREMENT_ID, {
      page_path: pathname,
    });
  }, [pathname]);

  // Global delegated tracking for forms, buttons, and links
  useEffect(() => {
    if (!GA_MEASUREMENT_ID) return;

    function handleClick(e) {
      const target = e.target;
      if (!(target instanceof Element)) return;

      const link = target.closest("a[href]");
      if (link) {
        const href = link.getAttribute("href") || "";
        const linkText = compactLabel(
          link.getAttribute("aria-label") || link.textContent || ""
        );
        let isOutbound = false;
        try {
          const url = new URL(href, window.location.origin);
          isOutbound = url.origin !== window.location.origin && /^https?:/i.test(url.protocol);
        } catch {
          isOutbound = false;
        }

        trackEvent(isOutbound ? "outbound_click" : "link_click", {
          link_url: href.slice(0, 150),
          link_text: linkText,
          is_outbound: isOutbound,
          page_path: window.location.pathname,
        });
        return;
      }

      const button = target.closest("button, [role='button'], input[type='submit']");
      if (button) {
        const buttonText = compactLabel(
          button.getAttribute("data-track") ||
            button.getAttribute("aria-label") ||
            button.textContent ||
            button.getAttribute("value") ||
            ""
        );
        trackEvent("button_click", {
          button_text: buttonText || "icon_button",
          button_id: button.id || undefined,
          page_path: window.location.pathname,
        });
      }
    }

    function handleSubmit(e) {
      const form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      trackEvent("form_submit", {
        form_id: form.id || form.getAttribute("name") || "unnamed_form",
        form_action: form.getAttribute("action") || window.location.pathname,
        page_path: window.location.pathname,
      });
    }

    document.addEventListener("click", handleClick, { passive: true });
    document.addEventListener("submit", handleSubmit, { passive: true });
    return () => {
      document.removeEventListener("click", handleClick);
      document.removeEventListener("submit", handleSubmit);
    };
  }, []);

  if (!GA_MEASUREMENT_ID) return null;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
      <Script id="ga4-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          window.gtag = gtag;
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}', { page_path: window.location.pathname });
        `}
      </Script>
    </>
  );
}
