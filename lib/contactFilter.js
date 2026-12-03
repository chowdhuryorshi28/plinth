/**
 * Contact-sharing prevention utility for Plinth messaging.
 * Blocks phone numbers, social media links, emails, messaging handles,
 * and external URLs so all negotiations and deals stay securely on Plinth.
 */

const BENGALI_DIGITS = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

const WORD_DIGITS = {
  zero: "0",
  oh: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  shunno: "0",
  ek: "1",
  dui: "2",
  tin: "3",
  char: "4",
  pach: "5",
  choy: "6",
  sat: "7",
  aat: "8",
  noy: "9",
  "শূন্য": "0",
  "এক": "1",
  "দুই": "2",
  "তিন": "3",
  "চার": "4",
  "পাঁচ": "5",
  "ছয়": "6",
  "ছয়": "6",
  "সাত": "7",
  "আট": "8",
  "নয়": "9",
  "নয়": "9",
};

const SOCIAL_DOMAINS = [
  "facebook.com",
  "fb.com",
  "fb.me",
  "m.me",
  "messenger.com",
  "instagram.com",
  "instagr.am",
  "ig.me",
  "whatsapp.com",
  "wa.me",
  "t.me",
  "telegram.me",
  "telegram.org",
  "linkedin.com",
  "lnkd.in",
  "twitter.com",
  "x.com",
  "t.co",
  "tiktok.com",
  "snapchat.com",
  "snap.com",
  "discord.gg",
  "discord.com",
  "discordapp.com",
  "skype.com",
  "viber.com",
  "signal.me",
  "signal.org",
  "imo.im",
  "line.me",
  "wechat.com",
  "threads.net",
  "linktr.ee",
  "linktree.com",
  "bio.link",
  "beacons.ai",
  "pinterest.com",
  "behance.net",
  "dribbble.com",
  "youtube.com",
  "youtu.be",
  "reddit.com",
  "bit.ly",
  "tinyurl.com",
  "goo.gl",
  "ow.ly",
  "cutt.ly",
  "rb.gy",
  "is.gd",
  "shorturl.at",
  "rebrand.ly",
  "tiny.cc",
];

// Architecture, image, and document extensions that should NOT be mistaken for domain names
const SAFE_FILE_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "tif", "svg", "ico",
  "pdf", "dwg", "dxf", "skp", "rvt", "rfa", "rte", "max", "3ds", "blend",
  "obj", "fbx", "stl", "dae", "ifc", "pln", "pla", "lxo", "c4d", "mb", "ma",
  "psd", "ai", "eps", "indd", "fig", "xd",
  "zip", "rar", "7z", "tar", "gz",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "json",
  "mp4", "mov", "avi", "mkv", "webm", "mp3", "wav",
]);

function normalizeText(input) {
  if (!input || typeof input !== "string") return "";
  let s = input
    // Strip zero-width / invisible characters
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\uFE0F\u20E3]/g, "")
    // Convert fullwidth ASCII (FF01-FF5E) to standard ASCII
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    // Convert Bengali digits to ASCII digits
    .replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] || ch);

  // Normalize obfuscated [dot] / (dot) / [at] / (at)
  s = s
    .replace(/\s*[\[(]\s*dot\s*[\])]\s*/gi, ".")
    .replace(/\s*[\[(]\s*at\s*[\])]\s*/gi, "@");

  return s;
}

function hasSpelledOutPhoneNumber(normalized) {
  const tokens = normalized
    .toLowerCase()
    .split(/[^a-z\u0980-\u09FF0-9]+/)
    .filter(Boolean);

  let run = 0;
  let digits = "";
  for (const tok of tokens) {
    if (WORD_DIGITS[tok] !== undefined) {
      run += 1;
      digits += WORD_DIGITS[tok];
      if (run >= 6 && (digits.startsWith("01") || digits.startsWith("880") || run >= 8)) {
        return true;
      }
    } else if (/^\d+$/.test(tok) && tok.length <= 4) {
      run += tok.length;
      digits += tok;
      if (run >= 7 && (digits.startsWith("01") || digits.startsWith("880") || run >= 9)) {
        return true;
      }
    } else {
      run = 0;
      digits = "";
    }
  }
  return false;
}

function hasPhoneNumber(normalized) {
  // 1. Bangladesh mobile numbers (013-019) with optional +88 / 880 and arbitrary separators
  // Matches: 01840150075, +880 1840-150075, 017 12 34 56 78, 0*1*7*1*2*3*4*5*6*7*8, 8801840150075
  const bdMobileRegex = /(?<!\d)(?:\+?88[\s\-._/()*]*)?0?1[3-9](?:[\s\-._/()*]*\d){8}(?!\d)/;
  if (bdMobileRegex.test(normalized)) return true;

  // 2. International phone numbers starting with + or 00 (e.g. +1 555-234-5678, +44 7911 123456)
  const intlPhoneRegex = /(?:^|[\s(,;:])(?:\+|00)\s*[1-9](?:[\s\-._/()]*\d){6,14}(?!\d)/;
  if (intlPhoneRegex.test(normalized)) return true;

  // 3. Formatted phone numbers like (02) 9123456, 02-9123456, 123-456-7890, 98765 43210
  // Strip ISO/slash dates first so dates like 2026-12-03 or 12/03/2026 never trigger
  const withoutDates = normalized
    .replace(/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g, " ");

  const groupedPhoneRegex = /(?<!\d)(?:\(\d{2,5}\)|\d{2,5})[\s\-._]+\d{3,4}[\s\-._]+\d{3,5}(?!\d)/;
  if (groupedPhoneRegex.test(withoutDates)) return true;

  // Bangladesh landline: 02-XXXXXXX or 031-XXXXXX
  const bdLandlineRegex = /(?<!\d)0[2-9]\d?[\s\-._]+\d{6,8}(?!\d)/;
  if (bdLandlineRegex.test(withoutDates)) return true;

  // 4. Long contiguous or symbol-separated digit runs (10+ digits, excluding formatted currency with commas)
  const tokens = withoutDates.split(/\s+/);
  for (const rawTok of tokens) {
    // Allow large formatted BDT prices like 1,000,000,000 or ৳15,000,000
    if (/^[৳$€£]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(rawTok)) continue;
    const digitsOnly = rawTok.replace(/[^\d]/g, "");
    if (digitsOnly.length >= 10) return true;
  }

  // 5. Spaced single/pair digit obfuscation like "0 1 8 4 0 1 5 0 0 7 5"
  const spacedDigitsMatch = withoutDates.match(/(?<!\d)(?:\d[\s\-._*•|,]{1,3}){9,}\d(?!\d)/);
  if (spacedDigitsMatch) return true;

  // 6. Spelled-out phone numbers ("zero one seven...")
  if (hasSpelledOutPhoneNumber(withoutDates)) return true;

  return false;
}

function hasEmailAddress(normalized) {
  // Standard email
  if (/[a-z0-9._%+-]+\s*@\s*[a-z0-9.-]+\s*\.\s*[a-z]{2,}/i.test(normalized)) {
    return true;
  }
  // Obfuscated "name at gmail dot com"
  if (/\b[a-z0-9._%+-]+\s+at\s+(?:gmail|yahoo|outlook|hotmail|icloud|protonmail|live|msn)(?:\s+dot\s+[a-z]{2,}|\.[a-z]{2,})?/i.test(normalized)) {
    return true;
  }
  return false;
}

function isInternalPlinthUrl(urlText) {
  const lower = urlText.toLowerCase();
  if (lower.includes("localhost:3000") || lower.includes("plinth.")) return true;
  if (typeof window !== "undefined" && window.location?.host && lower.includes(window.location.host.toLowerCase())) {
    return true;
  }
  return false;
}

function hasSocialOrExternalLink(normalized) {
  const lower = normalized.toLowerCase();

  // 1. Known social media / messaging domains (even without https://)
  for (const domain of SOCIAL_DOMAINS) {
    const escaped = domain.replace(/\./g, "\\.");
    const re = new RegExp(`(^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, "i");
    if (re.test(lower)) return { matched: true, type: "social" };
  }

  // Obfuscated "facebook dot com", "instagram dot com", "t dot me", "wa dot me"
  if (/\b(facebook|fb|instagram|insta|whatsapp|wa|telegram|t|linkedin|twitter|tiktok|snapchat|discord|linktr)\s+dot\s+(com|me|gg|net|org|ee|io|co)\b/i.test(lower)) {
    return { matched: true, type: "social" };
  }

  // 2. Explicit URLs (http://, https://, www.)
  const urlMatches = normalized.match(/(?:https?:\/\/|www\.)[^\s]+/gi) || [];
  for (const u of urlMatches) {
    if (!isInternalPlinthUrl(u)) {
      return { matched: true, type: "link" };
    }
  }

  // 3. Bare domain-like links (e.g. mysite.com/contact, bit.ly/xyz) excluding safe file extensions
  const bareDomainRegex = /\b([a-z0-9-]{2,}\.(?:com|net|org|io|me|gg|co|bd|xyz|info|biz|app|dev|site|online|link|club|live|in|uk|us)(?:\/[^\s]*)?)\b/gi;
  let m;
  while ((m = bareDomainRegex.exec(normalized)) !== null) {
    const candidate = m[1].toLowerCase();
    if (isInternalPlinthUrl(candidate)) continue;
    const ext = candidate.split("/")[0].split(".").pop();
    if (SAFE_FILE_EXTENSIONS.has(ext)) continue;
    return { matched: true, type: "link" };
  }

  return { matched: false, type: null };
}

function hasSocialHandleOrSolicitation(normalized) {
  // 1. @username handles (3+ chars, not preceded by alphanumeric like email)
  if (/(?:^|\s)@[a-z0-9._]{3,}\b/i.test(normalized)) {
    return true;
  }

  // 2. Explicit social/messaging platform + handle/ID (e.g. "ig: studio_bd", "fb - john.doe", "discord: user#1234")
  if (/\b(?:whatsapp|whats\s*app|watsapp|telegram|instagram|insta|facebook|messenger|snapchat|linkedin|discord|skype|viber|wechat|imo|fb|ig|tg)(?:\s*[:=#]\s*|\s+-\s+)[a-z0-9._@+]{2,}/i.test(normalized)) {
    return true;
  }

  // 3. Off-platform contact invitations (e.g. "dm me on fb", "add me on whatsapp", "knock me on messenger", "call me", "text me on ig")
  if (/\b(?:dm|pm|msg|message|text|call|ring|ping|knock|contact|reach|add|find|follow|inbox|talk|chat|connect|send)\s+(?:me\s+)?(?:on|at|via|in|through)\s+(?:whatsapp|whats\s*app|watsapp|wa|telegram|tg|instagram|insta|ig|facebook|fb|messenger|snapchat|snap|linkedin|discord|skype|viber|imo|signal|wechat|phone|mobile|cell|email|mail|gmail)\b/i.test(normalized)) {
    return true;
  }

  // 4. Reverse phrasing: "my whatsapp is ...", "my fb id ...", "whatsapp number", "phone number", "contact number", "call on this"
  if (/\b(?:my\s+(?:whatsapp|whats\s*app|watsapp|telegram|instagram|insta|ig|facebook|fb|messenger|snapchat|linkedin|discord|skype|viber|imo|phone|mobile|cell|number|no\.?|contact|email|gmail)|(?:whatsapp|phone|mobile|cell|contact|imo|viber|bkash|nagad)\s+(?:number|no\.?|id|handle|link|account))\b/i.test(normalized)) {
    return true;
  }

  return false;
}

/**
 * Inspects a message or project text for blocked contact information.
 * @param {string} rawText
 * @returns {{ blocked: boolean, reasons: string[], message: string | null }}
 */
export function detectBlockedContact(rawText) {
  if (!rawText || typeof rawText !== "string" || !rawText.trim()) {
    return { blocked: false, reasons: [], message: null };
  }

  const normalized = normalizeText(rawText);
  const reasons = [];

  if (hasPhoneNumber(normalized)) {
    reasons.push("phone number");
  }

  const linkCheck = hasSocialOrExternalLink(normalized);
  if (linkCheck.matched) {
    reasons.push(linkCheck.type === "social" ? "social media link" : "external link");
  }

  if (hasEmailAddress(normalized)) {
    reasons.push("email address");
  }

  if (hasSocialHandleOrSolicitation(normalized)) {
    reasons.push("social media handle or off-platform contact");
  }

  if (reasons.length === 0) {
    return { blocked: false, reasons: [], message: null };
  }

  const uniqueReasons = [...new Set(reasons)];
  return {
    blocked: true,
    reasons: uniqueReasons,
    message: `Blocked (${uniqueReasons.join(", ")} detected): Sharing phone numbers, social media links, emails, or external contact details is not allowed. Please discuss and finalize all deals directly on Plinth.`,
  };
}

/**
 * Masks any contact info in already-stored messages (defense-in-depth for historical messages).
 * @param {string} rawText
 * @returns {string}
 */
export function maskBlockedContacts(rawText) {
  if (!rawText || typeof rawText !== "string") return rawText;

  // Never alter internal Plinth system cards/offers generated by the app
  if (/^(?:🎉|💼|❌)/.test(rawText.trim())) {
    return rawText;
  }

  let out = rawText;

  // Mask Bangladesh & international phone numbers
  out = out.replace(
    /(?<!\d)(?:\+?88[\s\-._/()*]*)?0?1[3-9](?:[\s\-._/()*]*\d){8}(?!\d)/g,
    "[phone hidden — keep deals on Plinth]"
  );
  out = out.replace(
    /(^|[\s(,;:])(?:\+|00)\s*[1-9](?:[\s\-._/()]*\d){6,14}(?!\d)/g,
    "$1[phone hidden — keep deals on Plinth]"
  );

  // Mask emails
  out = out.replace(
    /[a-z0-9._%+-]+\s*@\s*[a-z0-9.-]+\s*\.\s*[a-z]{2,}/gi,
    "[email hidden — keep deals on Plinth]"
  );

  // Mask external URLs & social links
  out = out.replace(/(?:https?:\/\/|www\.)[^\s]+/gi, (match) =>
    isInternalPlinthUrl(match) ? match : "[link hidden — keep deals on Plinth]"
  );

  for (const domain of SOCIAL_DOMAINS) {
    const escaped = domain.replace(/\./g, "\\.");
    const re = new RegExp(`(?:https?:\\/\\/)?(?:www\\.)?${escaped}(?:\\/[^\\s]*)?`, "gi");
    out = out.replace(re, "[social link hidden — keep deals on Plinth]");
  }

  return out;
}
