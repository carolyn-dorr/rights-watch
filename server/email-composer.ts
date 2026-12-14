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

  // Remove common RSS/CMS image & boilerplate lines (including captions adjacent to credits/expand prompts)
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
  text = text.replace(/[^.!?]*©\s*\d{4}[^.!?]*(?:Getty Images|AFP|AP|Reuters)[^.!?]*\.?/gi, "");
  // Fix missing spaces after sentence punctuation (e.g. "(DHS).Following" -> "(DHS). Following")
  text = text.replace(/([a-z0-9\)\]"'”’])\.([A-Z])/g, "$1. $2");
  text = text.replace(/\s+/g, " ").trim();

  // Drop incomplete trailing sentence fragments ending with […] or ...
  text = text.replace(/[^.!?]*\[\s*(?:…|\.{3})\s*\].*$/g, "").trim();
  text = text.replace(/[^.!?]*…\s*$/g, "").trim();

  // Protect common abbreviations before splitting into sentences
  const protectedText = text.replace(
    /\b(U\.S|U\.N|D\.C|Rep|Sen|Gov|Asm|Dr|Mr|Mrs|Ms|St|Jr|Sr|vs|Inc|Ltd|Dept|No|Jan|Feb|Mar|Apr|Aug|Sept|Oct|Nov|Dec)\./g,
    "$1__DOT__"
  );

  const rawSentences = protectedText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/__DOT__/g, ".").trim())
    .filter((s) => s.length >= 25 && /[.!?]["'”’]?$/.test(s));

  const normTitle = title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const sentences = rawSentences.filter((s) => {
    const normS = s.toLowerCase().replace(/[^a-z0-9]/g, "");
    return normS !== normTitle;
  });

  if (sentences.length === 0) {
    return source
      ? `Recent reporting from ${source} highlights urgent developments surrounding "${title}."`
      : `Recent reporting highlights urgent developments surrounding "${title}."`;
  }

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
 * Extracts an explicit bill number (e.g., "SB 1247", "AB 42", "H.R. 1234") if mentioned.
 */
function extractBillRef(text: string): string | null {
  const m = text.match(/\b((?:SB|AB|HB|HR|H\.R\.|S\.R\.|S\.)\s*\d{1,5})\b/i);
  return m ? m[1].toUpperCase().replace(/\s+/g, " ") : null;
}

/**
 * Returns a specific, cause-matched policy demand & opening tone tailored to
 * the exact story, agency, bill, or crisis — never a one-size-fits-all template.
 */
function buildStorySpecificParts(
  article: Article,
  protective: boolean
): { intro: string; demand: string } {
  const sourceLabel = article.source || "recent news reporting";
  const text = `${article.title} ${article.summary}`;
  const lower = text.toLowerCase();
  const c = (article.category || "").toLowerCase();
  const billRef = extractBillRef(text);

  // --- IMMIGRATION & ICE (granular by specific tactic/event) ---
  if (
    /\b(cbp|customs and border protection|border agent|border officer|border patrol|off-duty federal|off-duty officer)\b/.test(lower) &&
    /\b(shot|shoot|shoots|shooting|killed|killing|fatal|firearm|gunshot)\b/.test(lower)
  ) {
    return {
      intro: `I am writing as your constituent regarding deeply alarming reporting from ${sourceLabel} on a fatal shooting involving an off-duty U.S. Customs and Border Protection officer using a service firearm.`,
      demand: "I urge you to demand full public transparency and an independent criminal investigation into this killing, press federal and local authorities to release the officer's identity and the status of criminal charges, and support strict statutory limits and accountability governing when federal agents may carry or use service weapons off duty.",
    };
  }
  if (lower.includes("hunger strike") || (lower.includes("ice") && /\b(jail|jails|detention center|delaney hall|conditions)\b/.test(lower))) {
    return {
      intro: `I am writing as your constituent because reports of hunger strikes and inhumane conditions inside ICE detention facilities (${sourceLabel}) demand immediate oversight.`,
      demand: "Specifically, I urge you to demand independent inspections of ICE detention facilities, require humane medical and living standards for detainees, and oppose expanding private or unaccountable detention contracts.",
    };
  }
  if ((lower.includes("ice") || lower.includes("dhs")) && /\b(fatal|death|died|killed|missing evidence|guards)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding troubling ${sourceLabel} reporting on a detainee's fatal encounter in ICE custody and allegations of missing evidence.`,
      demand: "I urge you to call for an independent Inspector General and DOJ investigation into deaths in ICE custody, mandate full preservation of video and medical records, and hold responsible personnel accountable.",
    };
  }
  if (/\b(public defender|courthouse|courts|access to justice)\b/.test(lower) && /\b(ice|immigration)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to echo concerns raised by Bay Area public defenders (${sourceLabel}) that ICE arrests on county property are undermining access to the courts.`,
      demand: "I urge you to support clear protections barring civil immigration arrests at courthouses and county buildings so residents can appear in court and access public services without fear.",
    };
  }
  if (/\b(airport|sfo|terminal)\b/.test(lower) && /\b(ice|immigration|detain)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent after seeing ${sourceLabel} coverage of plain-clothes ICE agents forcibly detaining a mother and daughter at SFO without showing identification.`,
      demand: "I urge you to oppose expanding ICE enforcement deployments into airports, require agents to display clear identification during any public operation, and protect local sanctuary policies.",
    };
  }
  if (/\b(national guard|troops|military)\b/.test(lower) && /\b(cities|democratic-led|local objections)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to strongly object to the deployment of National Guard troops into U.S. cities over the objections of local leaders, as reported by ${sourceLabel}.`,
      demand: "I urge you to oppose domestic military deployments carried out without state and local consent and to use Congress's oversight and appropriations authority to enforce constitutional limits on domestic troop use.",
    };
  }
  if (/\b(excessive force|violent|abuse)\b/.test(lower) && /\b(ice|dhs)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding ${sourceLabel}'s documentation of repeated excessive force by ICE officers during arrests.`,
      demand: "I urge you to push for binding federal use-of-force standards for DHS and ICE agents, convene oversight hearings on enforcement abuses, and tie agency funding to independent accountability.",
    };
  }
  if (protective && /\b(sanctuary|shield immigrants|immigrant)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent in strong support of ${billRef ? `${billRef} and ` : ""}California's efforts to protect immigrant families from federal overreach, as covered by ${sourceLabel}.`,
      demand: `I urge you to vote for and champion ${billRef || "this legislation"}, ensure state and local resources are not diverted to federal deportation raids, and fund legal aid for vulnerable residents.`,
    };
  }

  // --- ENVIRONMENT, WATER, CLIMATE & AI ---
  if (/\b(data center|data centers)\b/.test(lower) && /\b(water|disclose|electricity|groundwater)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to support Assemblymember Diane Papan's bills requiring data centers to disclose their water consumption and protecting overdrafted groundwater basins (${sourceLabel}).`,
      demand: "I urge you to support mandatory water-use reporting for data centers and oppose industry carve-outs that leave California residents and local water systems paying the price for unchecked hyperscale build-outs.",
    };
  }
  if (/\b(clean air|emission|waiver|vehicle)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding the federal attempt to revoke California's Clean Air Act waiver, as reported by ${sourceLabel}.`,
      demand: "I urge you to defend California's long-standing authority to set stronger vehicle emission standards and support legal and legislative efforts to keep clean-air protections in place.",
    };
  }
  if (/\b(national monument|bears ears|grand staircase|mining|drilling|public lands)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to oppose opening protected national monuments and sacred Indigenous lands to mining and drilling (${sourceLabel}).`,
      demand: "I urge you to support legislation restoring full monument boundaries and protections for Bears Ears, Grand Staircase-Escalante, and other federal public lands, in consultation with tribal nations.",
    };
  }
  if (/\b(permitting bill|fossil fuel)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to oppose the permitting legislation highlighted by ${sourceLabel} that weakens environmental review and accelerates fossil-fuel infrastructure.`,
      demand: "I urge you to vote against permitting rollbacks that bypass NEPA review or community input, and instead support clean-energy permitting reform that protects air, water, and frontline communities.",
    };
  }
  if (/\b(ai|artificial intelligence)\b/.test(lower) && /\b(safety|control|chip|nvidia)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding ${sourceLabel} reporting on urgent gaps in AI safety and export oversight.`,
      demand: "I urge you to support enforceable AI safety testing, independent transparency standards, and strict oversight of high-risk AI deployment rather than leaving safeguards to voluntary corporate pledges.",
    };
  }

  // --- FOREIGN POLICY & WAR (granular by conflict/issue) ---
  if (/\b(sudan|darfur)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent about the catastrophic humanitarian crisis in Sudan, where the death toll has surpassed 150,000 while international aid lags (${sourceLabel}).`,
      demand: "I urge you to push for emergency U.S. humanitarian funding for displaced Sudanese civilians, back diplomatic pressure for an immediate ceasefire, and enforce strict accountability on external arms transfers fueling the war.",
    };
  }
  if (/\b(gaza|palestinian|israel)\b/.test(lower) && /\b(grand jury|subpoena|posts|speech)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to raise alarm over ${sourceLabel} reporting on a secret grand jury targeting political speech about Gaza.`,
      demand: "I urge you to defend First Amendment protections for political expression and demand DOJ oversight to ensure grand-jury powers are not used to intimidate activists or chill protected speech.",
    };
  }
  if (/\b(gaza|palestinian|ceasefire)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding ${sourceLabel} coverage of the ongoing humanitarian devastation in Gaza and U.S. diplomatic policy.`,
      demand: "I urge you to support an immediate, lasting ceasefire, demand unhindered humanitarian aid delivery for civilians, and condition U.S. weapons transfers on strict compliance with international humanitarian law.",
    };
  }
  if (/\b(iran|hormuz|carrier group|defund the iran war)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to urge Congress to halt further military escalation with Iran, following ${sourceLabel} reporting.`,
      demand: "I urge you to assert Congress's constitutional war powers, oppose funding for unauthorized military action against Iran, and press the administration to pursue de-escalation and diplomacy.",
    };
  }
  if (/\b(yemen)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding ${sourceLabel} warnings that Yemen is facing a worsening humanitarian catastrophe.`,
      demand: "I urge you to support sustained U.S. humanitarian assistance for Yemeni civilians and oppose military escalations that endanger civilian infrastructure and aid corridors.",
    };
  }

  // --- VOTING RIGHTS ---
  if (/\b(voter.*purge|voter roll|non-citizens|latino.*voter)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to oppose mass voter-roll purges that risk disenfranchising eligible voters, as detailed by ${sourceLabel}.`,
      demand: "I urge you to enforce the National Voter Registration Act's protections against last-minute purges, oppose flawed list-matching algorithms that disproportionately flag Latino and minority voters, and support federal voting-rights legislation.",
    };
  }
  if (/\b(midterm|election|ballot|aclu.*voter)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding ${sourceLabel} reporting on ongoing efforts needed to safeguard voting access and election integrity.`,
      demand: "I urge you to support dedicated funding for nonpartisan election administration, protect election workers from intimidation, and defend accessible early and mail-in voting.",
    };
  }

  // --- WOMEN'S RIGHTS ---
  if (/\b(pregnant workers|pwfa|eeoc)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to oppose federal moves to weaken enforcement of the bipartisan Pregnant Workers Fairness Act (${sourceLabel}).`,
      demand: "I urge you to press the EEOC to uphold full workplace accommodations for pregnant workers as Congress enacted, and to oppose any regulatory rollback of these protections.",
    };
  }
  if (/\b(abortion|reproductive|maternal)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding ${sourceLabel} reporting on the fight to protect abortion access and reproductive healthcare.`,
      demand: "I urge you to support legislation codifying federal and state abortion protections, safeguard medication abortion access, and protect patients and providers from interstate legal retaliation.",
    };
  }

  // --- EDUCATION ---
  if (/\b(title i|title 1|funding formula)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to strongly oppose any proposal to eliminate or weaken the federal Title I funding formula (${sourceLabel}).`,
      demand: "I urge you to protect Title I funding for public schools serving low-income students and reject budget changes that would strip essential classroom resources from underserved communities.",
    };
  }
  if (/\b(withheld education|dei.*education|education funds)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding the federal government withholding public education funds over political conditions, as reported by ${sourceLabel}.`,
      demand: "I urge you to demand the immediate release of congressionally appropriated education funding and oppose unlawful conditions that penalize local school districts.",
    };
  }

  // --- HEALTHCARE & SAFETY NET ---
  if (/\b(big beautiful bill|medicaid|snap|food stamps|budget reconciliation)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to urge you to oppose budget legislation that slashes Medicaid, SNAP, and essential healthcare support for working families (${sourceLabel}).`,
      demand: "I urge you to vote no on any reconciliation package that cuts Medicaid or food assistance, and to protect affordable coverage for low-income families, children, and seniors.",
    };
  }

  // --- DISABILITY RIGHTS ---
  if (/\b(ada|accessibility|wheelchair|federal buildings|gsa)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to oppose GSA guidance weakening Americans with Disabilities Act accessibility enforcement in federal buildings (${sourceLabel}).`,
      demand: "I urge you to demand the reversal of any rollback to wheelchair or sensory accessibility standards and ensure strict federal compliance with the ADA.",
    };
  }

  // --- LGBTQIA+ RIGHTS ---
  if (/\b(lgbtq|trans|transgender)\b/.test(lower) && /\b(funding|youth|program)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to protest federal funding cuts to LGBTQIA+ youth support and crisis programs (${sourceLabel}).`,
      demand: "I urge you to work to restore federal funding for LGBTQIA+ youth mental health and crisis-prevention services and oppose targeted cuts to vulnerable young people.",
    };
  }
  if (/\b(trans|transgender|lgbtq)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding ${sourceLabel} reporting on legal and policy threats to LGBTQIA+ and transgender rights.`,
      demand: "I urge you to support full non-discrimination protections, defend access to gender-affirming medical care, and speak out against discriminatory restrictions.",
    };
  }

  // --- GUN VIOLENCE ---
  if (/\b(assault weapons|ar-15|preempt)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to oppose federal efforts to override state assault-weapons bans, as covered by ${sourceLabel}.`,
      demand: "I urge you to vote against any bill that preempts state gun-safety laws and to support strong, enforceable restrictions on military-style assault weapons and high-capacity magazines.",
    };
  }

  // --- RACIAL JUSTICE & POLICING ---
  if (/\b(doj|police|pattern of abuse|consent decree)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding the Justice Department dropping civil rights investigations into police departments with documented patterns of abuse (${sourceLabel}).`,
      demand: "I urge you to demand oversight of the DOJ Civil Rights Division, support federal pattern-or-practice enforcement and consent decrees, and advance national police accountability legislation.",
    };
  }
  if (/\b(hate crime|buffalo shooter|white supremac)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent in response to ${sourceLabel} coverage highlighting the devastating impact of racist hate crimes.`,
      demand: "I urge you to support stronger federal and state hate-crime prevention programs, accurate incident reporting, and targeted resources to protect communities facing bias-motivated violence.",
    };
  }

  // --- HOUSING & TENANT PROTECTIONS ---
  if (protective && /\b(tenant|eviction|rent stabilization|housing)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent to commend and support expanding just-cause eviction and tenant protections, as reported by ${sourceLabel}.`,
      demand: "I urge you to defend strong tenant protections, expand rent stabilization where possible, and invest in deeply affordable housing so local families are not priced out.",
    };
  }

  // --- LABOR RIGHTS ---
  if (/\b(child labor)\b/.test(lower)) {
    return {
      intro: `I am writing as your constituent regarding ${sourceLabel} reporting on persistent child-labor violations in the United States.`,
      demand: "I urge you to strengthen federal child-labor penalties, increase Department of Labor enforcement funding, and oppose any state or federal efforts to weaken youth work-hour and safety laws.",
    };
  }

  // --- CLEAN FALLBACK BY CATEGORY (still concise & non-spammy) ---
  if (protective) {
    return {
      intro: `I am writing as your constituent to express my support for ${billRef ? `${billRef} — ` : ""}"${article.title}" (${sourceLabel}).`,
      demand: `I urge you to support and vote in favor of ${billRef || "this measure"} so these protections are enacted and enforced.`,
    };
  }

  const fallbackByCategory: Record<string, string> = {
    "immigration & ice":
      "I urge you to demand congressional oversight of federal immigration enforcement, uphold due-process protections, and oppose abusive detention and raid practices.",
    "foreign policy & war":
      "I urge you to support congressional war-powers oversight, prioritize civilian protection and humanitarian aid, and uphold international humanitarian law.",
    "environment & land":
      "I urge you to protect environmental, clean-air, and water safeguards and oppose rollbacks that harm local communities.",
    "voting rights":
      "I urge you to defend equitable ballot access and oppose policies that make it harder for eligible citizens to vote.",
    "women's rights":
      "I urge you to defend reproductive healthcare and workplace equality protections for women and families.",
    "lgbtqia+ rights":
      "I urge you to uphold civil rights and healthcare protections for LGBTQIA+ individuals and youth.",
    "education":
      "I urge you to protect public school funding and defend students' and educators' rights.",
    "gun violence":
      "I urge you to support evidence-based gun safety laws and defend state authority to regulate dangerous firearms.",
    "healthcare":
      "I urge you to protect Medicaid, SNAP, and affordable healthcare access for working families.",
    "disability rights":
      "I urge you to defend full ADA enforcement and accessibility standards.",
    "racial justice":
      "I urge you to support civil rights enforcement and accountability for systemic racial inequities.",
    "housing & homelessness":
      "I urge you to support tenant protections and expanded investment in affordable housing.",
    "labor rights":
      "I urge you to uphold workplace safety, fair wages, and collective-bargaining protections.",
    "freedom of press":
      "I urge you to defend First Amendment press freedoms and oppose retaliation against journalists.",
    "indigenous rights":
      "I urge you to respect tribal sovereignty, uphold treaty obligations, and protect Indigenous lands.",
  };

  return {
    intro: `I am writing as your constituent regarding recent ${sourceLabel} reporting on "${article.title}."`,
    demand:
      fallbackByCategory[c] ||
      "I urge you to review this issue closely, speak out publicly, and use your legislative and oversight authority to protect the people affected.",
  };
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
 * Generates a clean, natural, cause-specific constituent email draft with
 * complete sentences, a tailored policy demand, and a clickable source link.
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
  const { intro, demand } = buildStorySpecificParts(article, protective);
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

  const closing = protective
    ? "Thank you for your time and service. I would appreciate hearing where you stand on this measure and whether you plan to support it."
    : "Thank you for your time and attention to this issue. I would appreciate a response letting me know your position and what specific steps your office plans to take.";

  const paragraphs = [
    "Dear Representative,",
    intro,
    cleanSummary,
    linkLine,
    demand,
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
    const refMatch = trimmed.match(/^Reference\s*\(([^)]+)\):\s*(https?:\/\/\S+)$/i);
    if (refMatch) {
      const source = escapeHtml(refMatch[1]);
      const url = escapeHtml(refMatch[2]);
      return `<p style="margin:0 0 14px 0;line-height:1.6;">Reference: <a href="${url}" style="color:#0f766e;text-decoration:underline;">${source} article</a></p>`;
    }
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
