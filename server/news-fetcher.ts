/**
 * Live news fetcher for Rights Watch.
 * STRICT filtering: only actual human rights violations, policy threats, and civil rights
 * issues that warrant contacting representatives. No entertainment, sports, business,
 * weather, or general news.
 */

import { storage } from "./storage";
import { CATEGORIES, USER_SIGNATURE } from "@shared/schema";
import type { Article } from "@shared/schema";

// --- RSS Feed Sources (focused on politics/rights/policy) ---
const RSS_FEEDS = [
  // === Major international/national ===
  { url: "https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml", source: "The New York Times" },
  { url: "https://rss.nytimes.com/services/xml/rss/nyt/US.xml", source: "The New York Times" },
  { url: "https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml", source: "The New York Times" },
  { url: "https://www.theguardian.com/us-news/rss", source: "The Guardian" },
  { url: "https://www.theguardian.com/world/rss", source: "The Guardian" },
  { url: "https://feeds.bbci.co.uk/news/world/rss.xml", source: "BBC News" },
  { url: "https://www.aljazeera.com/xml/rss/all.xml", source: "Al Jazeera" },
  // === Investigative & human rights focused ===
  { url: "https://www.propublica.org/feeds/propublica/main", source: "ProPublica" },
  { url: "https://www.themarshallproject.org/rss/recent", source: "The Marshall Project" },
  { url: "https://theintercept.com/feed/", source: "The Intercept" },
  { url: "https://www.motherjones.com/feed/", source: "Mother Jones" },
  { url: "https://www.democracynow.org/democracynow.rss", source: "Democracy Now" },
  { url: "https://truthout.org/feed/", source: "Truthout" },
  { url: "https://www.commondreams.org/rss.xml", source: "Common Dreams" },
  { url: "https://www.rollingstone.com/politics/feed/", source: "Rolling Stone" },
  // === Rights advocacy organizations ===
  { url: "https://www.hrw.org/rss/news", source: "Human Rights Watch" },
  { url: "https://www.aclu.org/news/feed", source: "ACLU" },
  // === California / Bay Area ===
  { url: "https://www.latimes.com/california/rss2.0.xml", source: "Los Angeles Times" },
  { url: "https://calmatters.org/politics/feed/", source: "CalMatters" },
  { url: "https://calmatters.org/justice/feed/", source: "CalMatters" },
  { url: "https://calmatters.org/environment/feed/", source: "CalMatters" },
  { url: "https://calmatters.org/health/feed/", source: "CalMatters" },
  { url: "https://abc7news.com/feed/", source: "ABC7 Bay Area" },
  { url: "https://localnewsmatters.org/feed/", source: "Local News Matters" },
];

// ============================================================
// EXCLUSION: Hard-reject articles about these topics BEFORE any
// keyword matching. If ANY of these appear in title, skip it.
// ============================================================
const TITLE_EXCLUSIONS = [
  // Entertainment
  "oscar", "grammy", "emmy", "golden globe", "box office", "movie", "film festival",
  "celebrity", "red carpet", "netflix", "disney", "hulu", "streaming", "tv show",
  "reality tv", "concert", "album", "billboard", "music award", "broadway", "theater",
  "kardashian", "taylor swift", "beyonce", "super bowl halftime",
  // Sports
  "nfl", "nba", "mlb", "nhl", "fifa", "world cup", "super bowl", "playoff", "championship",
  "tournament", "soccer", "baseball", "basketball", "football score", "march madness",
  "ncaa", "draft pick", "free agent", "coach fired", "trade deadline",
  // Business/markets (unless tied to policy)
  "stock market", "dow jones", "s&p 500", "nasdaq", "earnings report", "quarterly earnings",
  "ipo", "cryptocurrency", "bitcoin price", "wall street", "hedge fund",
  // Weather/natural events (unless policy-related)
  "weather forecast", "tropical storm", "hurricane warning", "temperature",
  // Food/lifestyle
  "recipe", "restaurant", "travel guide", "vacation", "hotel", "fashion",
  "cooking", "wellness tip",
  // Tech products (not policy)
  "iphone", "android", "gadget", "app launch", "tech review", "startup funding",
  // Obituaries/soft news
  "dies at", "passed away", "obituary", "remembering",
  // Political drama/gossip/personality conflicts (not policy)
  "calls names", "name-calling", "insult", "slams", "claps back", "fires back",
  "feud with", "feud between", "mocks", "blasts", "rips into", "tears into",
  "goes viral", "trending", "backlash over", "controversy over comment",
  "war of words", "shouting match", "heated exchange", "sparks outrage",
  "awkward moment", "gaffe", "hot mic", "caught on camera",
  "approval rating", "poll numbers", "favorability", "popularity",
  "memoir", "book tour", "interview reveal", "personal life",
  "cory booker", "calls him", "calls her", "calls them",
  // Crime/accident stories (not systemic)
  "car crash", "fatal accident", "killed in crash", "robbery",
  "oil price", "gas price", "crude oil", "opec",
];

// ============================================================
// SIGNAL PHRASES: These phrases strongly indicate a human rights
// violation, policy threat, or civil rights issue. Articles must
// match at least one signal phrase OR hit the high keyword bar.
// ============================================================
const SIGNAL_PHRASES: Array<{ phrase: RegExp; category: string; weight: number }> = [
  // Immigration & ICE — must be about enforcement/policy, not generic immigration
  { phrase: /\bice\s+(?:arrest|raid|detain|deport|operation|sweep|enforcement)/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /deportation\s+(?:order|flight|plan|surge|increase|record)/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /detention\s+(?:center|facility|camp)/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /sanctuary\s+(?:city|state|policy|law)/i, category: "Immigration & ICE", weight: 4 },
  { phrase: /asylum\s+(?:seeker|ban|restriction|policy|rule)/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /\bundocumented\s+(?:immigrant|worker|resident)/i, category: "Immigration & ICE", weight: 4 },
  { phrase: /\bdaca\b/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /\bfamily\s+separation/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /\bself[-\s]?deportation/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /\bborder\s+(?:wall|crackdown|patrol\s+shoot|enforcement\s+surge)/i, category: "Immigration & ICE", weight: 4 },
  { phrase: /\bimmigration\s+(?:ban|crackdown|policy|enforcement|executive\s+order|rule|restriction)/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /\bmass\s+deportation/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /\bice\b.*\bairport/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /\bice\b.*\bdetain(?:ed|s)?\b.*(?:woman|man|mother|father|family|child)/i, category: "Immigration & ICE", weight: 5 },
  { phrase: /\bice\b.*\barrest(?:ed|s)?\b.*(?:airport|school|church|courthouse|hospital)/i, category: "Immigration & ICE", weight: 5 },

  // LGBTQIA+ Rights
  { phrase: /\banti[-\s]?trans(?:gender)?\s+(?:bill|law|ban|legislation|policy|rule)/i, category: "LGBTQIA+ Rights", weight: 5 },
  { phrase: /\bgender[-\s]?affirming\s+(?:care|treatment|ban|restrict)/i, category: "LGBTQIA+ Rights", weight: 5 },
  { phrase: /\bdrag\s+(?:ban|show\s+ban|restriction)/i, category: "LGBTQIA+ Rights", weight: 5 },
  { phrase: /\bdon'?t\s+say\s+gay/i, category: "LGBTQIA+ Rights", weight: 5 },
  { phrase: /\blgbtq?\+?\s+(?:rights|discrimination|ban|funding\s+cut|protection)/i, category: "LGBTQIA+ Rights", weight: 5 },
  { phrase: /\btransgender\s+(?:ban|military|bathroom|athlete|student|youth)/i, category: "LGBTQIA+ Rights", weight: 5 },
  { phrase: /\bconversion\s+therapy/i, category: "LGBTQIA+ Rights", weight: 5 },
  { phrase: /\bsame[-\s]?sex\s+(?:marriage|couple)\s+(?:ban|ruling|overturn)/i, category: "LGBTQIA+ Rights", weight: 5 },

  // Women's Rights
  { phrase: /\babortion\s+(?:ban|restrict|law|ruling|access|right|clinic\s+clos)/i, category: "Women's Rights", weight: 5 },
  { phrase: /\breproductive\s+(?:right|freedom|health|access)/i, category: "Women's Rights", weight: 5 },
  { phrase: /\broe\s+v\.?\s*wade/i, category: "Women's Rights", weight: 5 },
  { phrase: /\btitle\s+ix\s+(?:rollback|weaken|change|rule|restrict)/i, category: "Women's Rights", weight: 5 },
  { phrase: /\bpregnant\s+worker\s+(?:protection|fairness|right)/i, category: "Women's Rights", weight: 5 },
  { phrase: /\bmaternal\s+(?:mortality|death|health\s+crisis)/i, category: "Women's Rights", weight: 5 },
  { phrase: /\bgender\s+pay\s+(?:gap|inequity)/i, category: "Women's Rights", weight: 4 },
  { phrase: /\bfemicide/i, category: "Women's Rights", weight: 5 },
  { phrase: /\bplanned\s+parenthood\s+(?:fund|defund|cut|restrict)/i, category: "Women's Rights", weight: 5 },

  // Education — must be about policy/funding, not general school news
  { phrase: /\beducation\s+(?:funding\s+cut|budget\s+cut|defund)/i, category: "Education", weight: 5 },
  { phrase: /\btitle\s+i\s+(?:funding|cut|eliminat)/i, category: "Education", weight: 5 },
  { phrase: /\bbook\s+ban/i, category: "Education", weight: 5 },
  { phrase: /\bdei\s+(?:ban|executive\s+order|restrict|eliminat)/i, category: "Education", weight: 5 },
  { phrase: /\bschool\s+(?:funding\s+cut|voucher|privatiz)/i, category: "Education", weight: 5 },
  { phrase: /\bdepartment\s+of\s+education\s+(?:eliminat|abolish|cut|defund)/i, category: "Education", weight: 5 },
  { phrase: /\bstudent\s+loan\s+(?:forgiveness\s+block|repayment|cancel)/i, category: "Education", weight: 4 },
  { phrase: /\bcritical\s+race\s+theory\s+(?:ban|restrict)/i, category: "Education", weight: 5 },
  { phrase: /\bpell\s+grant\s+(?:cut|eliminat|reduc)/i, category: "Education", weight: 5 },

  // Gun Violence — must be policy/mass events, not individual crime
  { phrase: /\bmass\s+shooting/i, category: "Gun Violence", weight: 5 },
  { phrase: /\bschool\s+shooting/i, category: "Gun Violence", weight: 5 },
  { phrase: /\bgun\s+(?:control|reform|legislation|bill|law|safety|violence\s+(?:prevention|epidemic|crisis))/i, category: "Gun Violence", weight: 5 },
  { phrase: /\bassault\s+weapon\s+(?:ban|legislation)/i, category: "Gun Violence", weight: 5 },
  { phrase: /\bred\s+flag\s+law/i, category: "Gun Violence", weight: 5 },
  { phrase: /\bbackground\s+check\s+(?:bill|law|loophole)/i, category: "Gun Violence", weight: 5 },
  { phrase: /\bnra\s+(?:lobby|block|oppose|fund)/i, category: "Gun Violence", weight: 4 },

  // Racial Justice — must be about systemic issues, not individual incidents
  { phrase: /\bpolice\s+(?:brutality|misconduct|reform|shooting\s+(?:unarmed|protest))/i, category: "Racial Justice", weight: 5 },
  { phrase: /\bhate\s+crime\s+(?:surge|increase|legislation|report)/i, category: "Racial Justice", weight: 5 },
  { phrase: /\bwhite\s+supremac/i, category: "Racial Justice", weight: 5 },
  { phrase: /\bsystemic\s+racism/i, category: "Racial Justice", weight: 5 },
  { phrase: /\bconsent\s+decree\s+(?:end|drop|terminat)/i, category: "Racial Justice", weight: 5 },
  { phrase: /\bracial\s+(?:profiling|discrimination|justice|inequity)/i, category: "Racial Justice", weight: 5 },
  { phrase: /\baffirmative\s+action\s+(?:ban|ruling|overturn|end)/i, category: "Racial Justice", weight: 5 },
  { phrase: /\bcivil\s+rights\s+(?:rollback|violation|investigation|act)/i, category: "Racial Justice", weight: 5 },

  // Foreign Policy & War — civilian harm, war crimes, humanitarian crises
  { phrase: /\bcivilian\s+(?:casualties|death|killed|toll)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bwar\s+crime/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bhumanitarian\s+(?:crisis|catastrophe|aid\s+block|corridor)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bceasefire\s+(?:resolution|veto|reject|demand|call)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bgenocide/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bethnic\s+cleansing/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bfamine\s+(?:crisis|warning|spread)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\brefugee\s+(?:crisis|camp|displacement|million)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bweapons?\s+(?:shipment|transfer|sale)\s+(?:to\s+)?(?:israel|saudi)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bgaza\s+(?:bomb|strike|offensive|invasion|blockade|death|toll|famine|hospital)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\biran\s+(?:war|attack|bomb|strike|invasion|civilian|nuclear\s+(?:threat|strike))/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bsudan\s+(?:war|famine|genocide|crisis|displaced|darfur)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bpalestini?a?n?\s+(?:death|killed|civilian|hospital|school|refugee)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bdisplaced\s+(?:million|people|civilian|population)/i, category: "Foreign Policy & War", weight: 5 },
  { phrase: /\bun\s+security\s+council\s+(?:veto|resolution|block)/i, category: "Foreign Policy & War", weight: 5 },

  // Environment & Land — policy rollbacks, not weather
  { phrase: /\bepa\s+(?:rollback|weaken|cut|eliminat|rule\s+change|gut)/i, category: "Environment & Land", weight: 5 },
  { phrase: /\bnational\s+(?:monument|park)\s+(?:open|drill|mine|shrink|reduc|eliminat)/i, category: "Environment & Land", weight: 5 },
  { phrase: /\bclean\s+(?:air|water)\s+(?:act|rule|regulation|rollback|weaken)/i, category: "Environment & Land", weight: 5 },
  { phrase: /\bsacred\s+land/i, category: "Environment & Land", weight: 5 },
  { phrase: /\bemission\s+(?:standard|waiver|rollback)/i, category: "Environment & Land", weight: 5 },
  { phrase: /\bclimate\s+(?:policy|regulation|rollback|denial|executive\s+order)/i, category: "Environment & Land", weight: 5 },
  { phrase: /\bpipeline\s+(?:approv|build|protest|sacred)/i, category: "Environment & Land", weight: 5 },
  { phrase: /\bendangered\s+species\s+(?:act|protect|rollback)/i, category: "Environment & Land", weight: 5 },
  { phrase: /\benvironmental\s+(?:justice|racism|rollback|regulation)/i, category: "Environment & Land", weight: 5 },
  // Data centers — environmental justice, water/power use, community impact
  { phrase: /\bdata\s+center(?:s)?\b/i, category: "Environment & Land", weight: 5 },
  { phrase: /\bhyperscaler\b/i, category: "Environment & Land", weight: 5 },
  { phrase: /\bserver\s+farm/i, category: "Environment & Land", weight: 4 },
  { phrase: /\b(?:ai|artificial\s+intelligence)\s+(?:infrastructure|build[- ]?out|power\s+demand|electricity)/i, category: "Environment & Land", weight: 4 },
  { phrase: /\b(?:water|electricity|power|grid)\s+(?:consumption|usage|demand|strain)\b.*\b(?:data|tech|ai)/i, category: "Environment & Land", weight: 4 },
  // Local land use issues that affect communities
  { phrase: /\bzoning\s+(?:change|battle|fight|appeal|variance)/i, category: "Environment & Land", weight: 3 },
  { phrase: /\b(?:displaces?|displacement)\s+(?:residents?|families|community|neighborhood)/i, category: "Housing & Homelessness", weight: 4 },
  { phrase: /\b(?:eminent\s+domain|gentrification)\b/i, category: "Housing & Homelessness", weight: 4 },

  // Healthcare — policy, not medical news
  { phrase: /\bmedicaid\s+(?:cut|slash|restrict|work\s+require|block\s+grant|rollback)/i, category: "Healthcare", weight: 5 },
  { phrase: /\bhealth\s+(?:coverage|insurance)\s+(?:loss|cut|strip|eliminat)/i, category: "Healthcare", weight: 5 },
  { phrase: /\baca\s+(?:repeal|dismantle|undermine|rollback)/i, category: "Healthcare", weight: 5 },
  { phrase: /\bobamacare\s+(?:repeal|dismantle|undermine)/i, category: "Healthcare", weight: 5 },
  { phrase: /\bsnap\s+(?:cut|benefit|restrict|eliminat|slash)/i, category: "Healthcare", weight: 5 },
  { phrase: /\bfood\s+stamp\s+(?:cut|restrict|eliminat)/i, category: "Healthcare", weight: 5 },
  { phrase: /\buninsured\s+(?:rate|million|surge|increase)/i, category: "Healthcare", weight: 5 },
  { phrase: /\bdrug\s+price\s+(?:increase|hike|cap\s+repeal)/i, category: "Healthcare", weight: 4 },
  { phrase: /\bmental\s+health\s+(?:funding\s+cut|crisis|program\s+eliminat)/i, category: "Healthcare", weight: 5 },

  // Voting Rights
  { phrase: /\bvoter\s+(?:suppression|purge|registration\s+(?:restrict|purge))/i, category: "Voting Rights", weight: 5 },
  { phrase: /\bgerrymandering/i, category: "Voting Rights", weight: 5 },
  { phrase: /\bvoting\s+rights\s+(?:act|restrict|rollback|weaken)/i, category: "Voting Rights", weight: 5 },
  { phrase: /\bvoter\s+id\s+(?:law|restrict|strict)/i, category: "Voting Rights", weight: 5 },
  { phrase: /\belection\s+(?:interference|rigging|denial|subversion)/i, category: "Voting Rights", weight: 5 },
  { phrase: /\bredistric\w*\s+(?:unfair|partisan|racial)/i, category: "Voting Rights", weight: 5 },

  // Labor Rights
  { phrase: /\bminimum\s+wage\s+(?:block|oppose|cut|freeze)/i, category: "Labor Rights", weight: 5 },
  { phrase: /\bunion\s+(?:bust|break|restrict|ban|right\s+to\s+work)/i, category: "Labor Rights", weight: 5 },
  { phrase: /\bnlrb\s+(?:ruling|restrict|weaken|gut)/i, category: "Labor Rights", weight: 5 },
  { phrase: /\bchild\s+labor\s+(?:law|rollback|weaken|loophole)/i, category: "Labor Rights", weight: 5 },
  { phrase: /\bwage\s+theft/i, category: "Labor Rights", weight: 5 },
  { phrase: /\bworker\s+(?:safety|protection)\s+(?:rollback|cut|weaken|gut)/i, category: "Labor Rights", weight: 5 },

  // Freedom of Press
  { phrase: /\bpress\s+freedom\s+(?:threat|restrict|attack)/i, category: "Freedom of Press", weight: 5 },
  { phrase: /\bjournalist\s+(?:arrest|detain|kill|threat|attack|imprison)/i, category: "Freedom of Press", weight: 5 },
  { phrase: /\bcensor(?:ship|ed)\s+(?:media|news|press|journalist)/i, category: "Freedom of Press", weight: 5 },
  { phrase: /\bfirst\s+amendment\s+(?:threat|violation|restrict)/i, category: "Freedom of Press", weight: 5 },
  { phrase: /\bbroad?cast\s+licens\w*\s+(?:revok|threat|pull)/i, category: "Freedom of Press", weight: 5 },

  // Indigenous Rights
  { phrase: /\bsacred\s+(?:land|site)\s+(?:threat|destroy|desecrat|mine|drill)/i, category: "Indigenous Rights", weight: 5 },
  { phrase: /\btribal\s+(?:sovereignty|land|right|treaty)/i, category: "Indigenous Rights", weight: 5 },
  { phrase: /\bstanding\s+rock/i, category: "Indigenous Rights", weight: 5 },
  { phrase: /\bindigenous\s+(?:land|right|treaty|communit)/i, category: "Indigenous Rights", weight: 5 },
  { phrase: /\bnative\s+american\s+(?:right|land|treaty|sacred)/i, category: "Indigenous Rights", weight: 5 },

  // Disability Rights
  { phrase: /\bada\s+(?:rollback|weaken|gut|restrict|enforcement)/i, category: "Disability Rights", weight: 5 },
  { phrase: /\bdisability\s+(?:right|benefit|funding)\s+(?:cut|rollback|restrict|eliminat)/i, category: "Disability Rights", weight: 5 },
  { phrase: /\baccessibility\s+(?:standard|requirement)\s+(?:weaken|rollback|cut)/i, category: "Disability Rights", weight: 5 },

  // Housing & Homelessness
  { phrase: /\beviction\s+(?:surge|crisis|moratorium\s+end|protection\s+(?:end|expire))/i, category: "Housing & Homelessness", weight: 5 },
  { phrase: /\baffordable\s+housing\s+(?:crisis|cut|defund|shortage)/i, category: "Housing & Homelessness", weight: 5 },
  { phrase: /\bhomeless(?:ness)?\s+(?:crisis|crackdown|ban|criminali)/i, category: "Housing & Homelessness", weight: 5 },
  { phrase: /\bsection\s+8\s+(?:cut|waitlist|restrict|eliminat)/i, category: "Housing & Homelessness", weight: 5 },
  { phrase: /\bhousing\s+(?:discrimination|segregation|crisis\s+(?:worsen|deepen))/i, category: "Housing & Homelessness", weight: 5 },

  // General government overreach / executive action patterns
  { phrase: /\bexecutive\s+order\s+(?:ban|restrict|eliminat|revoke|target)/i, category: "Racial Justice", weight: 4 },
  { phrase: /\bfunding\s+(?:cut|slash|eliminat|freeze|withh[eo]ld)\b/i, category: "Education", weight: 3 },
];

// Additional "rights violation" signal words that boost confidence
const VIOLATION_SIGNALS = [
  "human rights", "civil rights", "rights violation", "unconstitutional", "discriminat",
  "rollback", "executive order", "ban", "restrict", "defund", "eliminate",
  "crackdown", "suppress", "threaten", "undermine", "gut", "strip", "revoke",
  "vulnerable", "marginalized", "disproportionate", "systemic",
];

// Location/coordinates data
const LOCATION_DATA: Record<string, { lat: string; lng: string; region: string; country: string }> = {
  "washington": { lat: "38.9072", lng: "-77.0369", region: "United States", country: "United States" },
  "new york": { lat: "40.7128", lng: "-74.0060", region: "United States", country: "United States" },
  "los angeles": { lat: "34.0522", lng: "-118.2437", region: "United States", country: "United States" },
  "chicago": { lat: "41.8781", lng: "-87.6298", region: "United States", country: "United States" },
  "texas": { lat: "31.9686", lng: "-99.9018", region: "United States", country: "United States" },
  "florida": { lat: "27.6648", lng: "-81.5158", region: "United States", country: "United States" },
  "california": { lat: "36.7783", lng: "-119.4179", region: "California", country: "United States" },
  "san francisco": { lat: "37.7749", lng: "-122.4194", region: "San Francisco, CA", country: "United States" },
  "sfo": { lat: "37.6213", lng: "-122.3790", region: "San Francisco, CA", country: "United States" },
  "oakland": { lat: "37.8044", lng: "-122.2712", region: "San Francisco, CA", country: "United States" },
  "san jose": { lat: "37.3382", lng: "-121.8863", region: "San Francisco, CA", country: "United States" },
  "bay area": { lat: "37.5630", lng: "-122.3255", region: "San Francisco, CA", country: "United States" },
  "sacramento": { lat: "38.5816", lng: "-121.4944", region: "California", country: "United States" },
  "san mateo": { lat: "37.5630", lng: "-122.3255", region: "San Mateo, CA", country: "United States" },
  "gaza": { lat: "31.3547", lng: "34.3088", region: "Middle East", country: "Palestine" },
  "palestine": { lat: "31.9522", lng: "35.2332", region: "Middle East", country: "Palestine" },
  "israel": { lat: "31.0461", lng: "34.8516", region: "Middle East", country: "Israel" },
  "ukraine": { lat: "48.3794", lng: "31.1656", region: "Europe", country: "Ukraine" },
  "russia": { lat: "61.5240", lng: "105.3188", region: "Europe", country: "Russia" },
  "iran": { lat: "32.4279", lng: "53.6880", region: "Middle East", country: "Iran" },
  "sudan": { lat: "15.5007", lng: "32.5599", region: "Africa", country: "Sudan" },
  "afghanistan": { lat: "33.9391", lng: "67.7100", region: "Asia", country: "Afghanistan" },
  "myanmar": { lat: "21.9162", lng: "95.9560", region: "Asia", country: "Myanmar" },
  "mexico": { lat: "23.6345", lng: "-102.5528", region: "Americas", country: "Mexico" },
  "china": { lat: "35.8617", lng: "104.1954", region: "Asia", country: "China" },
  "congo": { lat: "-4.0383", lng: "21.7587", region: "Africa", country: "Democratic Republic of Congo" },
  "yemen": { lat: "15.5527", lng: "48.5164", region: "Middle East", country: "Yemen" },
  "syria": { lat: "34.8021", lng: "38.9968", region: "Middle East", country: "Syria" },
  "ethiopia": { lat: "9.1450", lng: "40.4897", region: "Africa", country: "Ethiopia" },
  "united states": { lat: "39.8283", lng: "-98.5795", region: "United States", country: "United States" },
};

// Perpetrator patterns
const PERPETRATOR_PATTERNS: Array<{ pattern: RegExp; perpetrator: string }> = [
  { pattern: /trump\s+admin/i, perpetrator: "Trump Administration" },
  { pattern: /\bice\b.*(?:arrest|raid|detain|deport)/i, perpetrator: "Trump Administration / ICE" },
  { pattern: /\bdhs\b|\bhomeland security\b/i, perpetrator: "Department of Homeland Security" },
  { pattern: /\bdoj\b|\bjustice department\b|\battorney general\b/i, perpetrator: "Department of Justice" },
  { pattern: /\bepa\b.*(?:roll|weaken|cut|elimin)/i, perpetrator: "EPA / Trump Administration" },
  { pattern: /\brepublican.*(?:bill|legislat|vote|pass|block)/i, perpetrator: "Congressional Republicans" },
  { pattern: /\bgop\b.*(?:bill|legislat|vote|pass|block)/i, perpetrator: "Congressional Republicans" },
  { pattern: /\bhouse\s+republican/i, perpetrator: "House Republicans" },
  { pattern: /\bsenate\s+republican/i, perpetrator: "Senate Republicans" },
  { pattern: /\bsupreme court\b/i, perpetrator: "U.S. Supreme Court" },
  { pattern: /\bpolice\b.*(?:kill|shoot|brutal|force)/i, perpetrator: "Law Enforcement" },
  { pattern: /\bisrael\b.*(?:strike|bomb|attack|raid|military)/i, perpetrator: "Israeli Military" },
  { pattern: /\brussia\b.*(?:attack|invade|bomb|missile)/i, perpetrator: "Russian Military" },
  { pattern: /\bexecutive order\b/i, perpetrator: "Trump Administration" },
];

// --- Strip all HTML and clean text for plain-text emails ---
function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#160;/g, " ")
    .replace(/&rsquo;/g, "\u2019")
    .replace(/&lsquo;/g, "\u2018")
    .replace(/&rdquo;/g, "\u201D")
    .replace(/&ldquo;/g, "\u201C")
    .replace(/&mdash;/g, "\u2014")
    .replace(/&ndash;/g, "\u2013")
    .replace(/&hellip;/g, "\u2026")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function stripHtml(raw: string): string {
  let text = raw;
  // Remove CDATA wrappers
  text = text.replace(/<!\[CDATA\[/g, "").replace(/\]\]>/g, "");
  // Decode HTML entities FIRST (handles double-encoded feeds like Guardian: &lt;p&gt; → <p>)
  // Run twice to handle double-encoding (&amp;amp; → &amp; → &)
  text = decodeEntities(text);
  text = decodeEntities(text);
  // Now strip actual HTML tags
  // Replace <br>, <p>, <li> with newlines for readability
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<\/p>/gi, "\n").replace(/<p[^>]*>/gi, "");
  text = text.replace(/<\/li>/gi, "\n").replace(/<li[^>]*>/gi, "- ");
  text = text.replace(/<\/(?:ul|ol|div|h[1-6]|blockquote|strong|em|b|i|a)>/gi, "");
  // Remove all remaining HTML tags (including self-closing and with attributes)
  text = text.replace(/<[^>]*>/g, "");
  // Remove orphaned URLs in brackets like [https://...]
  text = text.replace(/\[https?:\/\/[^\]]*\]/g, "");
  // Remove bare URLs
  text = text.replace(/https?:\/\/\S+/g, "");
  // Remove "Continue reading..." links common in RSS
  text = text.replace(/Continue reading\.{0,3}/gi, "");
  // Remove "Sign up for..." newsletter prompts
  text = text.replace(/- ?Sign up for[^\n]*/gi, "");
  // Clean up multiple newlines and spaces
  text = text.replace(/\n{3,}/g, "\n\n").replace(/ {2,}/g, " ").replace(/^\s+$/gm, "");
  return text.trim();
}

// --- Simple RSS XML parser ---
function parseRSSItems(xml: string, sourceName: string): Array<{
  title: string; summary: string; sourceUrl: string; source: string; publishedAt: string;
}> {
  const items: Array<{ title: string; summary: string; sourceUrl: string; source: string; publishedAt: string }> = [];
  const itemRegex = /<(?:item|entry)[\s>]([\s\S]*?)<\/(?:item|entry)>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const titleMatch = block.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
    const linkMatch = block.match(/<link[^>]*href="([^"]*)"[^>]*\/?>/i)
      || block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)
      || block.match(/<guid[^>]*>(https?[^<]*)<\/guid>/i);
    const descMatch = block.match(/<(?:description|summary|content:encoded)[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/(?:description|summary|content:encoded)>/i);
    const dateMatch = block.match(/<(?:pubDate|published|updated|dc:date)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated|dc:date)>/i);

    const title = stripHtml(titleMatch?.[1] || "");
    const link = linkMatch?.[1]?.trim() || "";
    const desc = stripHtml(descMatch?.[1] || "");
    const dateStr = dateMatch?.[1]?.trim() || "";

    if (title && link) {
      items.push({
        title,
        summary: desc.slice(0, 800) || title,
        sourceUrl: link,
        source: sourceName,
        publishedAt: dateStr ? new Date(dateStr).toISOString() : new Date().toISOString(),
      });
    }
  }
  return items;
}

// ============================================================
// STRICT categorization: signal-phrase-based with exclusion
// ============================================================
// Human rights orgs — auto-accept most content since these outlets ONLY publish rights news
const TRUSTED_RIGHTS_SOURCES = [
  "Human Rights Watch", "ACLU", "Democracy Now", "The Marshall Project",
  "ProPublica", "The Intercept", "Mother Jones", "Common Dreams", "Truthout",
];

function categorizeArticle(title: string, summary: string, source?: string): string | null {
  const titleLower = title.toLowerCase();
  const text = `${title} ${summary}`.toLowerCase();

  // Step 1: Hard exclusions — reject entertainment/sports/business
  for (const excl of TITLE_EXCLUSIONS) {
    if (titleLower.includes(excl)) {
      return null;
    }
  }

  // Step 2: Check signal phrases (high confidence)
  let bestCategory: string | null = null;
  let bestWeight = 0;

  for (const { phrase, category, weight } of SIGNAL_PHRASES) {
    if (phrase.test(text)) {
      if (weight > bestWeight) {
        bestWeight = weight;
        bestCategory = category;
      }
    }
  }

  // Trusted rights-focused sources: accept any weighted match (even weight 3)
  // These outlets don't publish sports/entertainment noise
  const isTrusted = source && TRUSTED_RIGHTS_SOURCES.some(s => source.includes(s));
  if (isTrusted && bestWeight >= 3) return bestCategory;

  // Strong signal (weight >= 4) — auto-accept from any source
  if (bestWeight >= 4) return bestCategory;

  // Weight 3 from any source — require 1+ violation signal
  if (bestWeight >= 3 && bestCategory) {
    let violationCount = 0;
    for (const signal of VIOLATION_SIGNALS) {
      if (text.includes(signal)) violationCount++;
    }
    if (violationCount >= 1) return bestCategory;
  }

  // Trusted source with ANY signal match — accept
  if (isTrusted && bestWeight >= 1) return bestCategory;

  return null;
}

// --- Extract location ---
function extractLocation(title: string, summary: string): { lat: string; lng: string; region: string; country: string } {
  const text = `${title} ${summary}`.toLowerCase();
  for (const [place, data] of Object.entries(LOCATION_DATA)) {
    if (text.includes(place)) return data;
  }
  return LOCATION_DATA["united states"];
}

// --- Extract perpetrator ---
function extractPerpetrator(title: string, summary: string): string {
  const text = `${title} ${summary}`;
  for (const { pattern, perpetrator } of PERPETRATOR_PATTERNS) {
    if (pattern.test(text)) return perpetrator;
  }
  return "";
}

// --- Extract affected group ---
function extractAffectedGroup(category: string): string {
  const groups: Record<string, string> = {
    "Immigration & ICE": "Immigrants, asylum seekers, mixed-status families",
    "LGBTQIA+ Rights": "LGBTQIA+ individuals, transgender youth",
    "Women's Rights": "Women, pregnant individuals, families",
    "Education": "Students, educators, families",
    "Gun Violence": "Communities affected by gun violence",
    "Racial Justice": "Communities of color, Black Americans",
    "Foreign Policy & War": "Civilians in conflict zones",
    "Environment & Land": "Environmental communities, Indigenous peoples",
    "Healthcare": "Patients, low-income families, Medicaid recipients",
    "Voting Rights": "Voters, communities of color",
    "Labor Rights": "Workers, union members",
    "Freedom of Press": "Journalists, media organizations",
    "Indigenous Rights": "Indigenous communities, tribal nations",
    "Disability Rights": "Americans with disabilities",
    "Housing & Homelessness": "Renters, unhoused individuals, low-income families",
  };
  return groups[category] || "";
}

// --- Is this a local article? ---
function isLocalArticle(title: string, summary: string): boolean {
  const text = `${title} ${summary}`.toLowerCase();
  const localTerms = [
    "san mateo", "san francisco", "california", "bay area",
    "sacramento", "newsom", "ca legislature", "sfo",
    "oakland", "san jose", "peninsula", "silicon valley",
    "marin", "contra costa", "alameda county", "santa clara",
    "wiener", "becker", "papan", "panetta",
    // All San Mateo County cities
    "redwood city", "daly city", "south san francisco", "san bruno",
    "burlingame", "millbrae", "foster city", "belmont", "san carlos",
    "menlo park", "east palo alto", "half moon bay", "pacifica",
    "hillsborough", "atherton", "woodside", "portola valley",
    "brisbane", "colma", "broadmoor", "emerald hills",
    // Local officials
    "mullin", "jackie speier", "kevin mullin", "david canepa",
    "noelia corzo", "warren slocum", "ray mueller",
  ];
  return localTerms.some(t => text.includes(t));
}

// --- Generate email draft for an article ---
function generateDraftForArticle(article: Article): {
  articleId: number; subject: string; body: string; tone: string;
  status: string; sentTo: null; sentAt: null; createdAt: string;
} {
  // Only generate support emails for actual bills, laws, and legislation
  // NOT for general positive statements, rhetoric, or speeches
  const textLower = `${article.title} ${article.summary}`.toLowerCase();
  const isActualLegislation = /\b(?:bill|act|law|legislation|resolution|ordinance|amendment|statute|h\.?r\.?\s*\d|s\.?\s*\d|sb\s*\d|ab\s*\d|hb\s*\d)\b/i.test(textLower);
  const isProtectiveAction = /\b(?:pass(?:es|ed)?|sign(?:s|ed)?\s+into\s+law|introduc(?:es|ed)|enact(?:s|ed)?|approv(?:es|ed)?|codif(?:y|ies|ied))\b/i.test(textLower);
  const isProtective = isActualLegislation && isProtectiveAction && 
    /\b(?:protect|shield|safeguard|expand|strengthen|guarantee|preserve|defend|fund(?:s|ed|ing)?)\b/i.test(textLower);

  let subject: string;
  let body: string;

  if (isProtective) {
    subject = `Support for: ${article.title}`;
    body = `Dear Representative,

I am writing as your constituent to express my strong support for the legislation described below. Protective laws like this are exactly what we need to safeguard the rights of all Americans.

Issue: ${article.title}

${article.summary}

I urge you to co-sponsor and vote in favor of this legislation, and to do everything in your power to ensure it passes. We need more elected officials willing to stand up for the rights of the most vulnerable.

Please use your platform and influence to advance similar protections wherever possible.

${USER_SIGNATURE}`;
  } else {
    subject = `Urgent: Action Needed on ${article.title}`;
    body = `Dear Representative,

I am writing as a deeply concerned constituent regarding a matter that threatens the fundamental human rights of the people you were elected to serve.

Issue: ${article.title}

${article.summary}

${article.affectedGroup ? `The ${article.affectedGroup} affected by this action deserve better from their government.` : "The people affected by this action deserve better from their government."} I strongly urge you to:

1. Publicly condemn this action
2. Use every legislative and legal tool at your disposal to oppose it
3. Support any legislation that would reverse or mitigate the damage
4. Hold hearings and demand accountability from those responsible

I expect you to represent the values of your constituents — values of equality, dignity, and justice for all people regardless of their background. History is watching, and so are we.

Please respond with your position on this matter and the specific actions you plan to take.

${USER_SIGNATURE}`;
  }

  return {
    articleId: article.id,
    subject,
    body,
    tone: isProtective ? "supportive" : "urgent",
    status: "draft",
    sentTo: null,
    sentAt: null,
    createdAt: new Date().toISOString(),
  };
}

// --- Deduplicate ---
async function isDuplicate(title: string): Promise<boolean> {
  const existing = await storage.getArticles();
  const normalizedTitle = title.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
  for (const article of existing) {
    const existingNormalized = article.title.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
    if (existingNormalized === normalizedTitle) return true;
    if (normalizedTitle.slice(0, 50) === existingNormalized.slice(0, 50)) return true;
  }
  return false;
}

// --- Main fetch function ---
let fetchInProgress = false;
let totalFetched = 0;
let lastFetchResult: { newArticles: number; totalFeeds: number; errors: number; rejected: number; timestamp: string } | null = null;

export async function fetchLatestNews(): Promise<{ newArticles: number; totalFeeds: number; errors: number; rejected: number }> {
  if (fetchInProgress) {
    console.log("[news-fetcher] Fetch already in progress, skipping");
    return { newArticles: 0, totalFeeds: 0, errors: 0, rejected: 0 };
  }

  fetchInProgress = true;
  let newArticleCount = 0;
  let feedsProcessed = 0;
  let errors = 0;
  let rejected = 0;

  console.log(`[news-fetcher] Starting news fetch at ${new Date().toISOString()}`);

  for (const feed of RSS_FEEDS) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(feed.url, {
        signal: controller.signal,
        headers: {
          "User-Agent": "RightsWatch/1.0 (Human Rights News Monitor)",
          "Accept": "application/rss+xml, application/xml, text/xml, */*",
        },
      });
      clearTimeout(timeout);

      if (!response.ok) {
        errors++;
        continue;
      }

      const xml = await response.text();
      const items = parseRSSItems(xml, feed.source);
      feedsProcessed++;

      for (const item of items.slice(0, 10)) {
        // Skip old articles (older than 48 hours)
        const publishedTime = new Date(item.publishedAt).getTime();
        // 7-day window so we catch stories even if the user hasn't checked in for days
        if (Date.now() - publishedTime > 7 * 24 * 60 * 60 * 1000) continue;

        // STRICT categorize — skip if not a real human rights issue
        const category = categorizeArticle(item.title, item.summary, item.source);
        if (!category) {
          rejected++;
          continue;
        }

        // Check for duplicates
        const dupe = await isDuplicate(item.title);
        if (dupe) continue;

        // Extract metadata
        const location = extractLocation(item.title, item.summary);
        const perpetrator = extractPerpetrator(item.title, item.summary);
        const affectedGroup = extractAffectedGroup(category);
        const isLocal = isLocalArticle(item.title, item.summary);

        const article = await storage.createArticle({
          title: item.title,
          summary: item.summary,
          source: item.source,
          sourceUrl: item.sourceUrl,
          category,
          region: location.region,
          country: location.country,
          lat: location.lat,
          lng: location.lng,
          perpetrator,
          affectedGroup,
          connections: "",
          publishedAt: item.publishedAt,
          fetchedAt: new Date().toISOString(),
          isLocal,
        });

        const draft = generateDraftForArticle(article);
        await storage.createEmailDraft(draft);

        newArticleCount++;
        totalFetched++;
        console.log(`[news-fetcher] ACCEPTED: "${item.title.slice(0, 60)}" [${category}] from ${item.source}`);
      }
    } catch (err: any) {
      errors++;
    }
  }

  fetchInProgress = false;
  lastFetchResult = { newArticles: newArticleCount, totalFeeds: feedsProcessed, errors, rejected, timestamp: new Date().toISOString() };
  console.log(`[news-fetcher] Done. ${newArticleCount} accepted, ${rejected} rejected, ${errors} errors. Total: ${totalFetched}`);
  return { newArticles: newArticleCount, totalFeeds: feedsProcessed, errors, rejected };
}

export function getLastFetchResult() { return lastFetchResult; }
export function getTotalFetched() { return totalFetched; }

let fetchInterval: ReturnType<typeof setInterval> | null = null;

export function startPeriodicFetch(intervalMs: number = 5 * 60 * 1000) {
  setTimeout(() => {
    fetchLatestNews().catch(err => console.error("[news-fetcher] Initial fetch error:", err));
  }, 5000);
  fetchInterval = setInterval(() => {
    fetchLatestNews().catch(err => console.error("[news-fetcher] Periodic fetch error:", err));
  }, intervalMs);
  console.log(`[news-fetcher] Periodic fetch started (every ${intervalMs / 1000}s)`);
}

export function stopPeriodicFetch() {
  if (fetchInterval) { clearInterval(fetchInterval); fetchInterval = null; }
}
