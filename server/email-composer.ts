import type { Article } from "@shared/schema";
import { USER_SIGNATURE } from "@shared/schema";

/**
 * Strips RSS photo credits, WordPress boilerplate, and truncated fragments,
 * returning 2-3 complete sentences that NEVER cut off mid-word or mid-sentence.
 */
export function cleanArticleSummary(
  raw: string,
  title: string,
  source?: string,
  maxChars = 540
): string {
  if (!raw) return "";

  let text = raw;

  // Remove common RSS/CMS image & boilerplate lines (including caption lines right after "Click to expand Image" or right before "© ... Getty")
  const rawLines = text.split(/\r?\n/).map((l) => l.trim());
  const isCreditLine = (l: string) =>
    /^©\s*\d{4}/i.test(l) ||
    /\b(?:getty images|ap photo|afp via getty|reuters\/|photo by|image credit|credit:)\b/i.test(l);
  const isExpandLine = (l: string) => /^(?:click to )?(?:expand|view) image$/i.test(l);

  const lines: string[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (!line) continue;
    if (isExpandLine(line) || isCreditLine(line)) continue;
    // Skip photo caption line immediately followed by a photo credit line or immediately preceded by "Click to expand Image"
    const nextNonEmpty = rawLines.slice(i + 1).find((l) => l.length > 0) || "";
    const prevNonEmpty = [...rawLines.slice(0, i)].reverse().find((l) => l.length > 0) || "";
    if (isCreditLine(nextNonEmpty) || isExpandLine(prevNonEmpty)) continue;
    if (/^the post .+ appeared first on .+\.?$/i.test(line)) continue;
    if (/^(?:continue reading|read more|sign up for|subscribe to)\b/i.test(line)) continue;
    lines.push(line);
  }

  text = lines.join(" ");

  // Remove inline WordPress/RSS tails & ellipsis markers
  text = text.replace(/The post [\s\S]*? appeared first on [^.!?]*\.?/gi, "");
  text = text.replace(/Continue reading\.{0,3}/gi, "");
  text = text.replace(/Read more\.{0,3}/gi, "");
  // Remove photo captions that end with a photo credit inline
  text = text.replace(/[^.!?]*©\s*\d{4}[^.!?]*(?:Getty Images|AFP|AP|Reuters)[^.!?]*\.?/gi, "");
  // Fix missing spaces after sentence punctuation (e.g. "(DHS).Following" -> "(DHS). Following")
  text = text.replace(/([a-z0-9\)\]"'”’])\.([A-Z])/g, "$1. $2");
  text = text.replace(/\s+/g, " ").trim();

  // If the text has a truncated RSS marker like "[…]" or "[...]", drop that incomplete sentence
  text = text.replace(/[^.!?]*\[\s*(?:…|\.{3})\s*\].*$/g, "").trim();
  text = text.replace(/[^.!?]*…\s*$/g, "").trim();

  // Split into complete sentences only (must end with ., !, or ?)
  // Protect common abbreviations so we don't split on U.S., Rep., Sen., Dr., etc.
  const protectedText = text
    .replace(/\b(U\.S|U\.N|D\.C|Rep|Sen|Gov|Asm|Dr|Mr|Mrs|Ms|St|Jr|Sr|vs|Inc|Ltd|Dept|No|Jan|Feb|Mar|Apr|Aug|Sept|Oct|Nov|Dec)\./g, "$1__DOT__");

  const rawSentences = protectedText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/__DOT__/g, ".").trim())
    .filter((s) => s.length >= 25 && /[.!?]["'”’]?$/.test(s));

  // Filter out any sentence that just duplicates the headline verbatim
  const normTitle = title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const sentences = rawSentences.filter((s) => {
    const normS = s.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normS !== normTitle;
  });

  if (sentences.length === 0) {
    // Clean fallback if RSS only provided an incomplete stub
    return source
      ? `Recent reporting from ${source} highlights urgent developments surrounding "${title}."`
      : `Recent reporting highlights urgent developments surrounding "${title}."`;
  }

  // Accumulate up to 3 complete sentences within maxChars
  const chosen: string[] = [];
  let totalLen = 0;
  for (const s of sentences) {
    if (chosen.length >= 3) break;
    if (chosen.length > 0 && totalLen + s.length + 1 > maxChars) break;
    chosen.push(s);
    totalLen += s.length + 1;
  }

  return chosen.join(" ");
}

/**
 * Tailored, concrete constituent ask for each human rights category.
 */
function getCategoryAsk(category: string, isProtective: boolean): string {
  const c = (category || "").toLowerCase();

  if (isProtective) {
    if (c.includes("environment") || c.includes("land")) {
      return "I urge you to support and advance this legislation so communities have transparency and meaningful protections around water use, clean air, and local environmental impacts.";
    }
    if (c.includes("housing")) {
      return "I urge you to support and defend these tenant and housing protections so working families in our community can stay stably housed.";
    }
    if (c.includes("immigration")) {
      return "I urge you to support these protections and ensure our state and local resources uphold due process and community safety for immigrant families.";
    }
    return "I urge you to co-sponsor, vote for, and actively champion this measure so these protections become law.";
  }

  if (c.includes("immigration") || c.includes("ice")) {
    return "I urge you to demand congressional oversight of DHS and ICE enforcement practices, oppose abusive detention and raid tactics, and support legislation that guarantees due process and accountability.";
  }
  if (c.includes("foreign policy") || c.includes("war")) {
    return "I urge you to exercise congressional war-powers oversight, insist on compliance with international humanitarian law, and prioritize civilian protection and humanitarian relief.";
  }
  if (c.includes("environment") || c.includes("land")) {
    return "I urge you to oppose rollbacks of environmental and clean-air safeguards and support strong oversight of water, energy, and land-use impacts on local communities.";
  }
  if (c.includes("voting")) {
    return "I urge you to oppose discriminatory voter purges and restrictions, and to support federal and state protections that ensure every eligible voter can cast a ballot without barriers.";
  }
  if (c.includes("women") || c.includes("reproductive")) {
    return "I urge you to defend reproductive healthcare access and workplace protections for women, and to oppose policies that endanger patients or restrict essential care.";
  }
  if (c.includes("lgbtq")) {
    return "I urge you to stand firmly against discriminatory policies targeting LGBTQIA+ people and youth, and to support full civil rights and healthcare protections.";
  }
  if (c.includes("education")) {
    return "I urge you to protect public education funding, oppose cuts to Title I and student support programs, and defend academic freedom for students and educators.";
  }
  if (c.includes("gun")) {
    return "I urge you to support evidence-based gun safety legislation and protect state and local authority to keep communities safe from gun violence.";
  }
  if (c.includes("healthcare")) {
    return "I urge you to protect Medicaid, SNAP, and affordable healthcare access, and to oppose budget cuts that shift severe costs onto working families.";
  }
  if (c.includes("disability")) {
    return "I urge you to defend full ADA enforcement and accessibility standards, and to oppose any rollback of civil rights protections for people with disabilities.";
  }
  if (c.includes("racial justice")) {
    return "I urge you to support civil rights enforcement, independent accountability for law enforcement abuses, and policies that address systemic racial disparities.";
  }
  if (c.includes("housing")) {
    return "I urge you to support tenant protections, affordable housing investment, and humane policies that address the root causes of homelessness.";
  }
  if (c.includes("labor")) {
    return "I urge you to uphold strong workplace safety, child-labor enforcement, and collective-bargaining protections for working people.";
  }
  if (c.includes("press")) {
    return "I urge you to defend First Amendment press freedoms and oppose retaliation or intimidation against journalists.";
  }
  if (c.includes("indigenous")) {
    return "I urge you to respect tribal sovereignty, uphold federal treaty obligations, and protect sacred Indigenous lands and resources.";
  }

  return "I urge you to look closely at this issue, speak out publicly, and use your legislative and oversight authority to protect the rights of the people affected.";
}

/**
 * Determines whether an article describes a protective bill/law/action that
 * should receive a supportive email (vs. a harmful action to oppose).
 */
export function isProtectiveArticle(article: {
  title: string;
  summary: string;
  perpetrator?: string | null;
}): boolean {
  if (
    article.perpetrator?.includes("N/A") ||
    article.perpetrator?.includes("Protective")
  ) {
    return true;
  }

  const textLower = `${article.title} ${article.summary}`.toLowerCase();

  // Never mark clearly harmful bills/actions as supportive
  const harmfulSignals =
    /\b(?:block state|weak(?:en|ens)|revok(?:e|es|ed)|gut(?:s|ted)?|cut(?:s|ting)? funding|purge|ban(?:s|ned)?|detain(?:s|ed)?|excessive force|deeply flawed|eliminate|eliminating|rollback|drops? investigations|opens? national monuments to mining|vetoes? un resolution)\b/i;
  if (harmfulSignals.test(textLower)) {
    return false;
  }

  const isActualLegislation =
    /\b(?:bill|bills|act|law|legislation|resolution|ordinance|amendment|statute|h\.?r\.?\s*\d|s\.?\s*\d|sb\s*\d|ab\s*\d|hb\s*\d)\b/i.test(
      textLower
    );
  const isAdvancing =
    /\b(?:pass(?:es|ed)?|sign(?:s|ed)?\s+into\s+law|introduc(?:es|ed)|enact(?:s|ed)?|approv(?:es|ed)?|codif(?:y|ies|ied)|push(?:es|ing)?|votes? to expand)\b/i.test(
      textLower
    );
  const isPositiveGoal =
    /\b(?:protect|shield|safeguard|expand|strengthen|guarantee|preserve|defend|disclose|transparency|accountability|tenant protections|clean air|water use)\b/i.test(
      textLower
    );

  return isActualLegislation && isAdvancing && isPositiveGoal;
}

/**
 * Generates a clean, natural, well-structured constituent email draft with
 * complete sentences, a tailored policy ask, and a clickable source link.
 */
export function composeConstituentEmail(article: Article): {
  articleId: number;
  subject: string;
  body: string;
  tone: string;
  status: string;
  sentTo: null;
  sentAt: null;
  createdAt: string;
} {
  const protective = isProtectiveArticle(article);
  const cleanSummary = cleanArticleSummary(
    article.summary,
    article.title,
    article.source
  );
  const ask = getCategoryAsk(article.category, protective);
  const sourceLabel = article.source || "news reporting";
  const hasValidUrl =
    typeof article.sourceUrl === "string" &&
    /^https?:\/\//i.test(article.sourceUrl.trim());
  const linkLine = hasValidUrl
    ? `Reference (${sourceLabel}): ${article.sourceUrl.trim()}`
    : "";

  const subject = protective
    ? `Constituent Support: ${article.title}`
    : `Constituent Concern: ${article.title}`;

  const intro = protective
    ? `I am writing as your constituent to express my strong support for the measure highlighted in recent reporting from ${sourceLabel}: "${article.title}."`
    : `I am writing as your constituent to share my serious concern about recent reporting from ${sourceLabel}: "${article.title}."`;

  const closing = protective
    ? "Thank you for your time and service. I would appreciate hearing where you stand on this measure and whether you plan to support it."
    : "Thank you for your time and attention to this issue. I would appreciate a response letting me know your position and what specific steps your office plans to take.";

  const paragraphs = [
    "Dear Representative,",
    intro,
    cleanSummary,
    linkLine,
    ask,
    closing,
    USER_SIGNATURE,
  ].filter(Boolean);

  return {
    articleId: article.id,
    subject,
    body: paragraphs.join("\n\n"),
    tone: protective ? "supportive" : "urgent",
    status: "draft",
    sentTo: null,
    sentAt: null,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Converts a plain-text constituent email into clean HTML with clickable
 * hyperlinks so recipients see a real hyperlink in Gmail/Outlook.
 */
export function formatEmailAsHtml(plainBody: string): string {
  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const paragraphs = plainBody.split(/\n{2,}/).map((block) => {
    const trimmed = block.trim();
    // Turn "Reference (Source): https://..." into a clean hyperlinked line
    const refMatch = trimmed.match(/^Reference\s*\(([^)]+)\):\s*(https?:\/\/\S+)$/i);
    if (refMatch) {
      const source = escapeHtml(refMatch[1]);
      const url = escapeHtml(refMatch[2]);
      return `<p style="margin:0 0 14px 0;line-height:1.6;">Reference: <a href="${url}" style="color:#0f766e;text-decoration:underline;">${source} article</a></p>`;
    }
    // Auto-link any other bare URLs while preserving line breaks (e.g. signature)
    const escaped = escapeHtml(trimmed)
      .replace(
        /(https?:\/\/[^\s<]+)/g,
        '<a href="$1" style="color:#0f766e;text-decoration:underline;">$1</a>'
      )
      .replace(/\n/g, "<br>");
    return `<p style="margin:0 0 14px 0;line-height:1.6;">${escaped}</p>`;
  });

  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;color:#1f2937;">${paragraphs.join("")}</div>`;
}
