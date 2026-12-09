export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || "";

/**
 * Send a custom event to Google Analytics 4 (gtag).
 */
export function trackEvent(eventName, params = {}) {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", eventName, params);
}

/**
 * Fire the GA4 `generate_lead` key event for high-value conversion actions.
 */
export function trackLead(leadType, params = {}) {
  trackEvent("generate_lead", {
    lead_type: leadType,
    currency: "BDT",
    ...params,
  });
}

/**
 * Fire the GA4 standard `sign_up` event when a user registers.
 */
export function trackSignUp(method = "email", role) {
  trackEvent("sign_up", {
    method,
    ...(role ? { user_role: role } : {}),
  });
}
