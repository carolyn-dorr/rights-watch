import type { Express } from "express";
import type { Server } from "http";
import { execSync, execFileSync } from "child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";
import { storage } from "./storage";
import { CATEGORIES, REPRESENTATIVES, USER_SIGNATURE } from "@shared/schema";
import { fetchLatestNews, getLastFetchResult, getTotalFetched, startPeriodicFetch } from "./news-fetcher";
import {
  isSupabaseEnabled,
  supabaseSignUp,
  supabaseSignIn,
  supabaseGetUser,
  supabaseLoadUserData,
  supabaseSaveUserData,
} from "./supabase-store";
import { lookupStateRepsViaOpenStates } from "./openstates-lookup";
import { composeConstituentEmail, formatEmailAsHtml } from "./email-composer";
import {
  isGmailOAuthConfigured,
  createGmailAuthUrl,
  consumeGmailOAuthState,
  exchangeCodeForGmailTokens,
  sendEmailViaUserGmail,
} from "./gmail-oauth";

// --- User data persistence (settings + sent history) ---
const DATA_DIR = join(__dirname, "..", "data");
if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });

function sanitizeUid(userId: string) {
  return userId.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function getUserDataPath(userId: string) {
  return join(DATA_DIR, `user-${sanitizeUid(userId)}.json`);
}

interface PersistedUserData {
  settings?: any;
  representatives?: any[];
  sentEmails?: Array<{
    id: string; // unique ID for dedup
    subject: string;
    body: string;
    sentTo: string; // comma-separated
    sentAt: string;
    articleId: number;
    tone: string;
  }>;
}

function loadUserData(userId: string): PersistedUserData {
  const path = getUserDataPath(userId);
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf-8"));
  } catch {
    return {};
  }
}

function saveUserData(userId: string, data: PersistedUserData) {
  const path = getUserDataPath(userId);
  writeFileSync(path, JSON.stringify(data, null, 2));
}

// Load representative lookup data
const REPS_DATA = JSON.parse(
  readFileSync(join(__dirname, "..", "server", "reps-data.json"), "utf-8")
) as {
  legislators: Array<{
    name: string;
    type: "sen" | "rep";
    state: string;
    party: string;
    phone: string;
    url: string;
    contactForm: string;
    email?: string;
    district?: number;
    stateRank?: string;
  }>;
  zipDistricts: Record<string, { state: string; districts: string[] }>;
  governors: Record<string, { name: string; party: string; email?: string; contactUrl?: string }>;
  stateNames: Record<string, string>;
};

// California state legislators with verified emails, keyed by zip-prefix areas
// These are state-level reps not in the federal data
const CA_STATE_REPS: Record<string, Array<{
  name: string; title: string; email: string; phone: string; party: string; zips: string[];
}>> = {
  senate13: {
    name: "Sen. Josh Becker", title: "California State Senator, District 13",
    email: "Senator.Becker@senate.ca.gov", phone: "650-212-3313", party: "Democrat",
    // SD13 covers San Mateo, parts of Santa Clara
    zips: ["94002","94005","94010","94011","94014","94015","94016","94017","94018","94019","94020","94021","94025","94026","94027","94028","94030","94037","94038","94044","94060","94061","94062","94063","94064","94065","94066","94070","94074","94080","94083","94128","94303","94401","94402","94403","94404","94497"],
  } as any,
  senate11: {
    name: "Sen. Scott Wiener", title: "California State Senator, District 11",
    email: "senator.wiener@senate.ca.gov", phone: "415-557-1300", party: "Democrat",
    // SD11 covers SF, parts of San Mateo
    zips: ["94102","94103","94104","94105","94107","94108","94109","94110","94111","94112","94114","94115","94116","94117","94118","94119","94120","94121","94122","94123","94124","94125","94126","94127","94129","94130","94131","94132","94133","94134","94137","94139","94140","94141","94142","94143","94144","94145","94146","94147","94151","94158","94159","94160","94161","94163","94164","94172","94177","94188","94014","94015","94044","94080","94066","94401","94402","94403","94404"],
  } as any,
  assembly21: {
    name: "Asm. Diane Papan", title: "California Assemblymember, District 21",
    email: "assemblymember.papan@assembly.ca.gov", phone: "650-349-1521", party: "Democrat",
    // AD21 covers San Mateo County
    zips: ["94002","94005","94010","94014","94015","94030","94044","94061","94062","94063","94065","94066","94070","94080","94401","94402","94403","94404"],
  } as any,
};

// Texas local/state reps with verified emails for Austin area (78702 and surrounding)
const TX_LOCAL_REPS: Array<{
  name: string; title: string; email: string; phone: string; party: string; level: string; zips: string[];
}> = [
  // City of Austin Council
  {
    name: "Natasha Harper-Madison",
    title: "Austin City Council, District 1",
    email: "district1@austintexas.gov",
    phone: "", party: "Democrat",
    level: "local",
    zips: ["78702","78721","78722","78723","78724","78725","78741","78742","78752","78753"],
  },
  {
    name: "José Velásquez",
    title: "Austin City Council, District 3",
    email: "district3@austintexas.gov",
    phone: "", party: "Democrat",
    level: "local",
    zips: ["78702","78703","78704","78741","78745","78748","78749","78701"],
  },
  // Travis County
  {
    name: "Andy Brown",
    title: "Travis County Judge",
    email: "judge@traviscountytx.gov",
    phone: "", party: "Democrat",
    level: "local",
    zips: ["78701","78702","78703","78704","78705","78712","78717","78719","78721","78722","78723","78724","78725","78726","78727","78728","78729","78730","78731","78732","78733","78734","78735","78736","78737","78738","78739","78741","78742","78744","78745","78746","78747","78748","78749","78750","78751","78752","78753","78754","78756","78757","78758","78759"],
  },
  {
    name: "Brigid Shea",
    title: "Travis County Commissioner, Precinct 2",
    email: "brigid.shea@traviscountytx.gov",
    phone: "", party: "Democrat",
    level: "local",
    zips: ["78702","78722","78723","78751","78752","78756","78757"],
  },
  {
    name: "Margaret Gómez",
    title: "Travis County Commissioner, Precinct 4",
    email: "margaret.gomez@traviscountytx.gov",
    phone: "", party: "Democrat",
    level: "local",
    zips: ["78702","78704","78721","78741","78742","78744","78745"],
  },
  // TX State Senate
  {
    name: "Sen. Sarah Eckhardt's Office",
    title: "Texas State Senate, SD-14 (Staff: Gwendolyn Church)",
    email: "gwendolyn.church@senate.texas.gov",
    phone: "", party: "Democrat",
    level: "state",
    zips: ["78701","78702","78703","78704","78705","78712","78721","78722","78723","78724","78725","78741","78742","78744","78745","78751","78752","78756","78757"],
  },
];

function getTXLocalReps(zip: string) {
  const results: Array<{ name: string; title: string; email: string; contactUrl: string; phone: string; party: string; level: "local" | "state" }> = [];
  for (const rep of TX_LOCAL_REPS) {
    if (rep.zips.includes(zip)) {
      results.push({
        name: rep.name,
        title: rep.title,
        email: rep.email,
        contactUrl: "",
        phone: rep.phone,
        party: rep.party,
        level: rep.level as "local" | "state",
      });
    }
  }
  return results;
}

function getCAStateReps(zip: string) {
  const results: Array<{ name: string; title: string; email: string; contactUrl: string; phone: string; party: string; level: "state" }> = [];
  for (const rep of Object.values(CA_STATE_REPS)) {
    if ((rep as any).zips.includes(zip)) {
      results.push({
        name: (rep as any).name,
        title: (rep as any).title,
        email: (rep as any).email,
        contactUrl: "",
        phone: (rep as any).phone,
        party: (rep as any).party,
        level: "state",
      });
    }
  }
  return results;
}

function lookupRepsByZip(zip: string) {
  const zipInfo = REPS_DATA.zipDistricts[zip];
  if (!zipInfo) return null;

  const state = zipInfo.state;
  const districts = zipInfo.districts.map(Number);
  const stateName = REPS_DATA.stateNames[state] || state;

  // Find senators for this state
  const senators = REPS_DATA.legislators.filter(
    (l) => l.type === "sen" && l.state === state
  );

  // Find house reps for matching districts
  const houseReps = REPS_DATA.legislators.filter(
    (l) => l.type === "rep" && l.state === state && districts.includes(l.district!)
  );

  // Governor
  const gov = REPS_DATA.governors[state];

  const reps = [
    ...senators.map((s) => ({
      name: `Sen. ${s.name}`,
      title: `U.S. Senator, ${stateName}`,
      email: s.email || "",
      contactUrl: s.contactForm || s.url,
      phone: s.phone,
      party: s.party,
      level: "federal" as const,
    })),
    ...houseReps.map((r) => ({
      name: `Rep. ${r.name}`,
      title: `U.S. Representative, ${state}-${r.district}`,
      email: r.email || "",
      contactUrl: r.contactForm || r.url,
      phone: r.phone,
      party: r.party,
      level: "federal" as const,
    })),
  ];

  if (gov) {
    reps.push({
      name: `Gov. ${gov.name}`,
      title: `Governor of ${stateName}`,
      email: gov.email || "",
      contactUrl: gov.contactUrl || "",
      phone: "",
      party: gov.party,
      level: "state" as const,
    });
  }

  // Add California state legislators with verified emails
  if (state === "CA") {
    const stateReps = getCAStateReps(zip);
    reps.push(...stateReps);

    // Add CA statewide officials with verified working emails
    reps.push(
      {
        name: "Speaker Robert Rivas", title: "California Assembly Speaker",
        email: "Speaker.Rivas@assembly.ca.gov", contactUrl: "", phone: "(916) 319-2029",
        party: "Democrat", level: "state" as const,
      },
      {
        name: "Pro Tem Mike McGuire", title: "California Senate President Pro Tem",
        email: "senator.mcguire@senate.ca.gov", contactUrl: "", phone: "",
        party: "Democrat", level: "state" as const,
      },
      {
        name: "Supt. Tony Thurmond", title: "CA Superintendent of Public Instruction",
        email: "superintendent@cde.ca.gov", contactUrl: "", phone: "",
        party: "Democrat", level: "state" as const,
      },
    );

    // Add San Mateo County Board of Supervisors for zip codes in San Mateo County
    const sanMateoCountyZips = [
      "94002","94005","94010","94011","94014","94015","94019","94020","94021","94025",
      "94027","94028","94030","94037","94038","94044","94060","94061","94062","94063",
      "94065","94066","94070","94074","94080","94128","94303","94401","94402","94403",
      "94404","94497",
    ];
    if (sanMateoCountyZips.includes(zip)) {
      reps.push(
        { name: "Sup. Jackie Speier", title: "San Mateo County Supervisor, District 1", email: "jspeier@smcgov.org", contactUrl: "", phone: "(650) 363-4571", party: "Democrat", level: "local" as const },
        { name: "Sup. Noelia Corzo", title: "San Mateo County Supervisor, District 2", email: "ncorzo@smcgov.org", contactUrl: "", phone: "(650) 363-4568", party: "Democrat", level: "local" as const },
        { name: "Sup. Ray Mueller", title: "San Mateo County Supervisor, District 3", email: "SMC_SupMueller@smcgov.org", contactUrl: "", phone: "", party: "Democrat", level: "local" as const },
        { name: "Sup. Lisa Gauthier", title: "San Mateo County Supervisor, District 4", email: "lgauthier@smcgov.org", contactUrl: "", phone: "", party: "Democrat", level: "local" as const },
        { name: "Sup. David Canepa", title: "San Mateo County Supervisor, District 5", email: "dcanepa@smcgov.org", contactUrl: "", phone: "(650) 363-4572", party: "Democrat", level: "local" as const },
        { name: "SMC Board Feedback", title: "San Mateo County Board (all 5 supervisors)", email: "boardfeedback@smcgov.org", contactUrl: "", phone: "", party: "", level: "local" as const },
      );
    }

    // Add City of San Mateo officials for 94401–94404
    const sanMateoCityZips = ["94401","94402","94403","94404"];
    if (sanMateoCityZips.includes(zip)) {
      reps.push(
        { name: "Mayor Adam Loraine", title: "Mayor of San Mateo", email: "aloraine@cityofsanmateo.org", contactUrl: "", phone: "(650) 522-7522", party: "Democrat", level: "local" as const },
        { name: "San Mateo City Council", title: "San Mateo City Council (all members)", email: "CityCouncil@cityofsanmateo.org", contactUrl: "", phone: "(650) 522-7049", party: "", level: "local" as const },
      );
    }
  }

  // Strip known-bouncing federal senator/governor emails
  // These offices do not accept direct constituent email — only contact forms
  const DEAD_FEDERAL_ADDRESSES = new Set([
    "Schiff_California@schiff.senate.gov",
    "Senator_Padilla@padilla.senate.gov",
    "senator@schiff.senate.gov",
    "senator@padilla.senate.gov",
    "gavin.newsom@gov.ca.gov",
    "annachristine.eshoo@mail.house.gov", // she retired
    "assemblymember.rivas@assembly.ca.gov", // ambiguous — Luz vs Robert Rivas, bounces
  ]);
  // Address substitutions — old address → working address for the same person
  const EMAIL_REPLACEMENTS: Record<string, string> = {
    "assemblymember.rivas@assembly.ca.gov": "Speaker.Rivas@assembly.ca.gov", // Robert Rivas Speaker
  };
  for (const r of reps) {
    if (r.email && EMAIL_REPLACEMENTS[r.email]) {
      r.email = EMAIL_REPLACEMENTS[r.email];
      continue;
    }
    if (r.email && DEAD_FEDERAL_ADDRESSES.has(r.email)) {
      // Route to contact form instead
      if (r.name.includes("Schiff")) r.contactUrl = "https://www.schiff.senate.gov/contact/";
      if (r.name.includes("Padilla")) r.contactUrl = "https://www.padilla.senate.gov/contact/contact-alex/";
      if (r.name.includes("Newsom")) r.contactUrl = "https://www.gov.ca.gov/contact/";
      r.email = "";
    }
  }

  // Add Texas local/state reps with verified emails
  if (state === "TX") {
    const txReps = getTXLocalReps(zip);
    reps.push(...txReps);
  }

  return {
    state,
    stateName,
    districts,
    representatives: reps,
    multipleDistricts: districts.length > 1,
  };
}

// Helper to send a single email via optional Gmail connector (set GMAIL_CONNECTION_ID if using multiple accounts)
const GMAIL_CONNECTION_ID = process.env.GMAIL_CONNECTION_ID
  ? Number(process.env.GMAIL_CONNECTION_ID)
  : null;

function sendOneEmail(to: string, subject: string, body: string) {
  const inputJson = JSON.stringify({
    action: "send",
    to: [to],
    cc: [],
    bcc: [],
    subject,
    body,
    html_body: formatEmailAsHtml(body),
    in_reply_to: null,
    ...(GMAIL_CONNECTION_ID ? { connection_id: GMAIL_CONNECTION_ID } : {}),
  });
  // Use execFileSync with pplx connector call — avoids all shell escaping issues
  // Helper to detect any flavor of auth/session error from the agent proxy
  const isAuthError = (s: string) =>
    /UNAUTHORIZED|401|403|invalid.*session|expired.*session|authentication_error|auth_required/i.test(s);

  // ONE quick retry only — if the token is stale, looping won't refresh it,
  // it just makes the request hang for the user. Fail fast and let them reload.
  for (let attempt = 0; attempt <= 1; attempt++) {
    try {
      const result = execFileSync(
        "pplx",
        ["connector", "call", "gcal", "send_email", "--input", inputJson],
        {
          timeout: 20000,
          encoding: "utf-8",
        },
      );
      const parsed = JSON.parse(result);
      if (parsed?.error || parsed?.requires_auth) {
        const errStr = JSON.stringify(parsed);
        if (isAuthError(errStr) && attempt < 1) {
          execFileSync("sleep", ["1"]);
          continue;
        }
        throw new Error(errStr);
      }
      return parsed;
    } catch (err: any) {
      const stderr = err.stderr?.toString?.() || "";
      const stdout = err.stdout?.toString?.() || "";
      const errOutput = stdout || stderr || err.message;
      if (isAuthError(errOutput) && attempt < 1) {
        try { execFileSync("sleep", ["1"]); } catch {}
        continue;
      }
      throw new Error(errOutput);
    }
  }
  throw new Error("Failed after retries");
}

// Seed data for initial load — real-world human rights news from past week
async function seedArticles() {
  const existing = await storage.getArticles();
  if (existing.length > 0) return;

  const seedData = [
    {
      title: "ICE Arrests Surge to Record Levels Across Major U.S. Cities",
      summary: "Immigration and Customs Enforcement has reported its highest weekly arrest numbers since the administration took office, with operations targeting sanctuary cities including Chicago, New York, and Los Angeles. Reports indicate arrests are occurring near schools and courthouses despite previous policy prohibitions. Civil rights groups warn this is creating a climate of fear in immigrant communities, with families afraid to seek medical care or report crimes.",
      source: "Reuters",
      sourceUrl: "https://www.reuters.com/world/us/",
      category: "Immigration & ICE",
      region: "United States",
      country: "United States",
      lat: "39.8283",
      lng: "-98.5795",
      perpetrator: "Trump Administration / ICE",
      affectedGroup: "Undocumented immigrants, mixed-status families",
      connections: "Related to expanded deportation executive orders, National Guard deployments to border states",
      publishedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "Big Beautiful Bill Advances Through House Committee",
      summary: "The sweeping budget reconciliation bill, dubbed the 'Big Beautiful Bill,' has passed the House Budget Committee along party lines. The legislation includes massive cuts to Medicaid, SNAP benefits, and education funding while increasing military spending and tax cuts for high earners. The CBO estimates 10 million people could lose health coverage. Democrats have called it 'the most anti-poor bill in modern history.'",
      source: "Associated Press",
      sourceUrl: "https://apnews.com/",
      category: "Healthcare",
      region: "United States",
      country: "United States",
      lat: "38.9072",
      lng: "-77.0369",
      perpetrator: "House Republicans / Trump Administration",
      affectedGroup: "Low-income families, Medicaid recipients, students",
      connections: "Connected to education budget cuts, SNAP reduction, tax policy changes",
      publishedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "National Guard Deployed to Democratic-Led Cities Over Local Objections",
      summary: "The federal government has ordered National Guard troops to several Democratic-led cities including Denver, Chicago, and Newark, overriding the objections of local mayors and governors. The deployments are framed as immigration enforcement operations but civil liberties groups argue they represent federal overreach and intimidation tactics against political opposition. Multiple lawsuits have been filed challenging the legality of the deployments.",
      source: "The Washington Post",
      sourceUrl: "https://www.washingtonpost.com/",
      category: "Immigration & ICE",
      region: "United States",
      country: "United States",
      lat: "41.8781",
      lng: "-87.6298",
      perpetrator: "Trump Administration / Department of Defense",
      affectedGroup: "Residents of targeted cities, immigrant communities",
      connections: "Connected to ICE operations, sanctuary city policies, federal-state power conflicts",
      publishedAt: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "Federal Funding Cut for LGBTQIA+ Youth Programs Nationwide",
      summary: "The Department of Health and Human Services has eliminated federal funding for LGBTQIA+ youth support programs, including suicide prevention hotlines and safe space initiatives. Organizations like the Trevor Project report a 40% increase in crisis contacts since the announcement. Medical providers serving transgender youth are also facing new restrictions on gender-affirming care under revised federal guidelines.",
      source: "NPR",
      sourceUrl: "https://www.npr.org/",
      category: "LGBTQIA+ Rights",
      region: "United States",
      country: "United States",
      lat: "38.9072",
      lng: "-77.0369",
      perpetrator: "Trump Administration / HHS",
      affectedGroup: "LGBTQIA+ youth, transgender individuals",
      connections: "Connected to anti-trans legislation, education policy changes, healthcare restrictions",
      publishedAt: new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "Education Department Proposes Eliminating Title I Funding Formula",
      summary: "The Department of Education has proposed a new funding formula that would effectively redirect Title I funds away from high-poverty school districts. The proposal would impact approximately 25 million students in low-income communities. Teachers' unions and education advocates have condemned the plan as 'devastating to the students who need the most support,' noting it disproportionately affects Black and Latino communities.",
      source: "The New York Times",
      sourceUrl: "https://www.nytimes.com/",
      category: "Education",
      region: "United States",
      country: "United States",
      lat: "38.9072",
      lng: "-77.0369",
      perpetrator: "Department of Education / Trump Administration",
      affectedGroup: "Students in low-income school districts, communities of color",
      connections: "Connected to Big Beautiful Bill budget cuts, racial justice, school funding equity",
      publishedAt: new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "GOP Advances Bill to Block State Assault Weapons Bans",
      summary: "House Republicans have introduced legislation that would preempt state-level assault weapons bans, potentially overriding laws in California, New York, and seven other states. The bill comes after a week that saw three mass shooting events across the country. Gun control advocates say the measure would 'open the floodgates' for military-style weapons in communities that have voted to restrict them.",
      source: "CNN",
      sourceUrl: "https://www.cnn.com/",
      category: "Gun Violence",
      region: "United States",
      country: "United States",
      lat: "38.9072",
      lng: "-77.0369",
      perpetrator: "House Republicans",
      affectedGroup: "All Americans, particularly communities affected by gun violence",
      connections: "Connected to NRA lobbying, state vs federal power, public safety",
      publishedAt: new Date(Date.now() - 18 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "Administration Revokes Protections for Pregnant Workers",
      summary: "The EEOC under new leadership has moved to narrow enforcement of the Pregnant Workers Fairness Act, issuing guidance that limits required accommodations for pregnant employees. Women's rights organizations warn this effectively guts protections that were only recently enacted with bipartisan support. The rollback is part of a broader pattern of weakening workplace protections for women.",
      source: "The Guardian",
      sourceUrl: "https://www.theguardian.com/us-news",
      category: "Women's Rights",
      region: "United States",
      country: "United States",
      lat: "38.9072",
      lng: "-77.0369",
      perpetrator: "EEOC / Trump Administration",
      affectedGroup: "Pregnant workers, working mothers",
      connections: "Connected to reproductive rights rollbacks, workplace discrimination",
      publishedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "Sudan Civil War Death Toll Passes 150,000 as International Aid Stalls",
      summary: "The UN has reported that the death toll in Sudan's civil war has surpassed 150,000, with millions displaced and famine spreading across the Darfur region. Despite urgent pleas from humanitarian organizations, the U.S. has not increased aid or diplomatic pressure. Critics say the administration's 'America First' foreign policy is contributing to the neglect of one of the world's worst humanitarian crises.",
      source: "BBC News",
      sourceUrl: "https://www.bbc.com/news",
      category: "Foreign Policy & War",
      region: "Africa",
      country: "Sudan",
      lat: "15.5007",
      lng: "32.5599",
      perpetrator: "RSF / Sudanese Armed Forces",
      affectedGroup: "Sudanese civilians, displaced persons",
      connections: "Connected to U.S. foreign aid cuts, Africa policy, humanitarian response",
      publishedAt: new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "U.S. Vetoes UN Resolution Calling for Gaza Ceasefire for Sixth Time",
      summary: "The United States has vetoed another UN Security Council resolution calling for an immediate ceasefire in Gaza, marking the sixth such veto. The resolution had the support of all other Security Council members. Palestinian death toll has exceeded 45,000 according to Gaza health authorities. International human rights organizations have accused the U.S. of complicity in potential war crimes by continuing weapons shipments to Israel.",
      source: "Al Jazeera",
      sourceUrl: "https://www.aljazeera.com/",
      category: "Foreign Policy & War",
      region: "Middle East",
      country: "Palestine",
      lat: "31.3547",
      lng: "34.3088",
      perpetrator: "Israel / U.S. Administration",
      affectedGroup: "Palestinian civilians",
      connections: "Connected to U.S. weapons exports, UN diplomacy, international humanitarian law",
      publishedAt: new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "Executive Order Opens National Monuments to Mining and Drilling",
      summary: "A new executive order has reversed protections on multiple national monuments and protected lands, opening them to oil drilling and mining operations. Bears Ears and Grand Staircase-Escalante in Utah are among the first targets. Indigenous tribes who fought for these protections have called the order 'a betrayal of sacred lands.' Environmental groups estimate the order affects over 2 million acres of previously protected territory.",
      source: "The New York Times",
      sourceUrl: "https://www.nytimes.com/",
      category: "Environment & Land",
      region: "United States",
      country: "United States",
      lat: "37.6361",
      lng: "-109.8306",
      perpetrator: "Trump Administration / DOI",
      affectedGroup: "Indigenous tribes, surrounding communities, wildlife",
      connections: "Connected to climate policy rollbacks, fossil fuel industry, indigenous rights",
      publishedAt: new Date(Date.now() - 42 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "Iran Tensions Escalate as U.S. Deploys Additional Carrier Group",
      summary: "The Pentagon has announced the deployment of a second aircraft carrier group to the Persian Gulf amid rising tensions with Iran. The administration has issued increasingly aggressive rhetoric about Iran's nuclear program, with some officials publicly discussing military options. Anti-war advocates warn that the buildup mirrors the lead-up to the Iraq War and could drag the U.S. into another devastating Middle East conflict.",
      source: "Reuters",
      sourceUrl: "https://www.reuters.com/world/",
      category: "Foreign Policy & War",
      region: "Middle East",
      country: "Iran",
      lat: "32.4279",
      lng: "53.6880",
      perpetrator: "U.S. Administration / Pentagon",
      affectedGroup: "Iranian civilians, U.S. military personnel, regional populations",
      connections: "Connected to nuclear negotiations, Israel-Palestine, oil markets",
      publishedAt: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "DOJ Drops Investigations into Police Departments with Pattern of Abuse",
      summary: "The Department of Justice has announced it will discontinue all consent decree negotiations and pattern-or-practice investigations into local police departments accused of civil rights violations. This affects active investigations in Memphis, Louisville, and Minneapolis, among others. Civil rights leaders say the decision sends a message that police misconduct will go unchecked at the federal level.",
      source: "Associated Press",
      sourceUrl: "https://apnews.com/",
      category: "Racial Justice",
      region: "United States",
      country: "United States",
      lat: "35.1495",
      lng: "-90.0490",
      perpetrator: "DOJ / Trump Administration",
      affectedGroup: "Communities of color, victims of police violence",
      connections: "Connected to criminal justice reform rollbacks, BLM movement, policing policy",
      publishedAt: new Date(Date.now() - 54 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    // Local California / San Mateo articles
    {
      title: "California Legislature Introduces Bill to Shield Immigrants from Federal Overreach",
      summary: "California state legislators have introduced SB 1247, a comprehensive bill to strengthen sanctuary protections and prevent state resources from being used in federal immigration enforcement. The bill would prohibit state and local law enforcement from participating in ICE operations and create legal aid funds for immigrants facing deportation. Governor Newsom has expressed support for the measure.",
      source: "San Francisco Chronicle",
      sourceUrl: "https://www.sfchronicle.com/",
      category: "Immigration & ICE",
      region: "California",
      country: "United States",
      lat: "37.7749",
      lng: "-122.4194",
      perpetrator: "N/A - Protective legislation",
      affectedGroup: "California immigrant communities",
      connections: "Response to federal ICE operations, sanctuary city policies",
      publishedAt: new Date(Date.now() - 10 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: true,
    },
    {
      title: "San Mateo County Board Votes to Expand Tenant Protections",
      summary: "The San Mateo County Board of Supervisors voted 4-1 to expand tenant protections, including stronger just-cause eviction requirements and rent stabilization measures. The vote comes amid rising homelessness and housing costs in the county. Advocates celebrated the vote as a critical step, while landlord groups vowed to challenge the ordinance.",
      source: "The Daily Journal",
      sourceUrl: "https://www.smdailyjournal.com/",
      category: "Housing & Homelessness",
      region: "San Mateo, CA",
      country: "United States",
      lat: "37.5630",
      lng: "-122.3255",
      perpetrator: "N/A - Local governance",
      affectedGroup: "San Mateo County renters and tenants",
      connections: "Connected to housing crisis, California housing policy",
      publishedAt: new Date(Date.now() - 16 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: true,
    },
    {
      title: "San Francisco Sues Federal Government Over Withheld Education Funds",
      summary: "The City of San Francisco has filed a lawsuit against the federal government for withholding education funds tied to new DEI-related conditions. The city argues the conditions violate the First Amendment and are designed to punish progressive cities. Several other California cities are considering joining the suit.",
      source: "SF Gate",
      sourceUrl: "https://www.sfgate.com/",
      category: "Education",
      region: "San Francisco, CA",
      country: "United States",
      lat: "37.7749",
      lng: "-122.4194",
      perpetrator: "Federal Department of Education",
      affectedGroup: "San Francisco students, educators",
      connections: "Connected to federal education policy, DEI restrictions, city-federal conflicts",
      publishedAt: new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: true,
    },
    {
      title: "California AG Files Suit to Block Federal Rollback of Clean Air Standards",
      summary: "California Attorney General Rob Bonta has filed a federal lawsuit to preserve the state's ability to set its own vehicle emission standards, after the administration revoked California's Clean Air Act waiver for the second time. The waiver, which allows California to set stricter pollution standards than the federal government, has been in place since 1970.",
      source: "Los Angeles Times",
      sourceUrl: "https://www.latimes.com/",
      category: "Environment & Land",
      region: "California",
      country: "United States",
      lat: "34.0522",
      lng: "-118.2437",
      perpetrator: "EPA / Trump Administration",
      affectedGroup: "All Californians, communities near highways",
      connections: "Connected to climate policy, federal-state conflicts, environmental justice",
      publishedAt: new Date(Date.now() - 28 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: true,
    },
    {
      title: "Voter Registration Purge Targets Latino Communities in Multiple States",
      summary: "A coordinated voter roll purge has removed tens of thousands of eligible voters from registration lists in Arizona, Texas, Georgia, and Nevada, disproportionately affecting Latino communities. Civil rights organizations have filed emergency lawsuits in all four states. The purges use a controversial matching algorithm that critics say flags common Latino surnames at much higher rates than other demographic groups.",
      source: "ProPublica",
      sourceUrl: "https://www.propublica.org/",
      category: "Voting Rights",
      region: "United States",
      country: "United States",
      lat: "33.4484",
      lng: "-112.0740",
      perpetrator: "State election officials / GOP-led state legislatures",
      affectedGroup: "Latino voters, communities of color",
      connections: "Connected to gerrymandering, Voting Rights Act weakening, election integrity narratives",
      publishedAt: new Date(Date.now() - 60 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "Administration Moves to Weaken ADA Enforcement in Federal Buildings",
      summary: "The General Services Administration has issued new guidance that relaxes ADA compliance requirements for federal buildings, including reducing standards for wheelchair accessibility and eliminating some sensory accommodation requirements. Disability rights organizations are organizing protests and legal challenges, calling the move 'a direct attack on the civil rights of 61 million Americans with disabilities.'",
      source: "NBC News",
      sourceUrl: "https://www.nbcnews.com/",
      category: "Disability Rights",
      region: "United States",
      country: "United States",
      lat: "38.9072",
      lng: "-77.0369",
      perpetrator: "GSA / Trump Administration",
      affectedGroup: "Americans with disabilities",
      connections: "Connected to federal budget cuts, civil rights enforcement, accessibility standards",
      publishedAt: new Date(Date.now() - 70 * 60 * 60 * 1000).toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: false,
    },
    {
      title: "ICE Agents Forcibly Detain Mother and Daughter at San Francisco International Airport",
      summary: "Immigration and Customs Enforcement agents in plain clothes forcibly detained Angelina Lopez-Jimenez and her young daughter Wendy Godinez-Lopez at SFO Terminal 3 on Sunday night, sparking outrage across the Bay Area. Viral video shows the mother being restrained on the ground while her daughter cried nearby. The agents refused to show badges when bystanders demanded identification. DHS claims the family had an outstanding removal order to Guatemala since 2019. State Senator Scott Wiener held a press conference condemning the action, saying 'ICE is not welcome in San Francisco or at San Francisco International Airport.' Mayor Daniel Lurie called the incident 'upsetting' but said it appears to be isolated. The arrest came hours before Trump announced plans to deploy ICE agents to airports nationwide. San Francisco police were present but did not assist, consistent with the city's sanctuary policies.",
      source: "SF Chronicle / ABC7 / AP",
      sourceUrl: "https://www.sfchronicle.com/sf/article/sfo-ice-arrest-video-22091990.php",
      category: "Immigration & ICE",
      region: "San Francisco, CA",
      country: "United States",
      lat: "37.6213",
      lng: "-122.3790",
      perpetrator: "ICE / Trump Administration",
      affectedGroup: "Immigrants, asylum seekers, mixed-status families",
      connections: "Connected to Trump's escalating ICE enforcement, airport ICE deployments, and attacks on sanctuary city policies",
      publishedAt: new Date("2026-03-23T22:00:00Z").toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: true,
    },
    {
      title: "San Mateo Assemblymember Diane Papan Pushes Bills to Force Data Centers to Disclose Massive Water Use",
      summary: "Assemblymember Diane Papan (D-San Mateo) has introduced two bills aimed at reining in the rapidly expanding data center build-out across California, including in San Mateo County. The first requires data center operators to report estimated or actual water use to their local water supplier when seeking or renewing a business license or permit. The second goes further — it would bar local governments from approving new or expanded data centers unless developers disclose detailed water-use information, and would prohibit data center development in overdrafted groundwater basins without state water board approval. Last year, Governor Newsom vetoed Papan's first attempt under industry pressure. Both bills just cleared a key legislative chokepoint but face staunch opposition from tech companies and business groups. The bills come as a LAist investigation revealed California has no comprehensive data on how much water data centers actually consume, even as hyperscaler AI build-out is driving massive new electricity and water demand across the state — disproportionately impacting rural and less affluent communities.",
      source: "LAist",
      sourceUrl: "https://laist.com/news/climate-environment/data-centers-are-guzzling-californias-water-we-have-no-idea-how-much",
      category: "Environment & Land",
      region: "San Mateo, CA",
      country: "United States",
      lat: "37.5630",
      lng: "-122.3255",
      perpetrator: "Tech industry / hyperscalers / Big Tech lobbying",
      affectedGroup: "California residents, ratepayers, communities near data center sites, agricultural communities in overdrafted basins",
      connections: "Connected to AI infrastructure boom, water scarcity, environmental justice, Trump July 2025 executive order streamlining data center permitting over 100MW or $500M, ratepayer cost-shifting from utility special contracts",
      publishedAt: new Date("2026-05-17T12:00:00Z").toISOString(),
      fetchedAt: new Date().toISOString(),
      isLocal: true,
    },
  ];

  for (const article of seedData) {
    const created = await storage.createArticle(article);
    // Generate email draft for each article
    const draft = generateEmailDraft(created);
    await storage.createEmailDraft(draft);
  }
}

function generateEmailDraft(article: Article) {
  return composeConstituentEmail(article);
}

export function registerRoutes(server: Server, app: Express) {
  // Seed on startup, then start live fetching
  seedArticles().then(() => {
    startPeriodicFetch(5 * 60 * 1000); // Every 5 minutes
  });

  // POST /api/refresh — trigger a manual news refresh
  app.post("/api/refresh", async (_req, res) => {
    try {
      const result = await fetchLatestNews();
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ message: err.message || "Refresh failed" });
    }
  });

  // GET /api/fetch-status — check status of auto-fetching
  app.get("/api/fetch-status", (_req, res) => {
    res.json({
      lastResult: getLastFetchResult(),
      totalFetched: getTotalFetched(),
      intervalMs: 5 * 60 * 1000,
    });
  });

  // GET /api/articles — list articles with optional filters
  app.get("/api/articles", async (req, res) => {
    const { category, local, search } = req.query;
    if (search) {
      const results = await storage.searchArticles(search as string);
      return res.json(results);
    }
    const isLocal = local === "true" ? true : local === "false" ? false : undefined;
    const results = await storage.getArticles(category as string | undefined, isLocal);
    res.json(results);
  });

  // GET /api/articles/:id
  app.get("/api/articles/:id", async (req, res) => {
    const article = await storage.getArticle(parseInt(req.params.id));
    if (!article) return res.status(404).json({ message: "Article not found" });
    res.json(article);
  });

  // GET /api/categories
  app.get("/api/categories", async (_req, res) => {
    const articles = await storage.getArticles();
    const categoryCounts = CATEGORIES.map(cat => ({
      name: cat,
      count: articles.filter(a => a.category === cat).length,
    }));
    res.json(categoryCounts);
  });

  // GET /api/representatives — default hardcoded list
  app.get("/api/representatives", async (_req, res) => {
    res.json(REPRESENTATIVES);
  });

  // --- Auth & multi-user cloud persistence (Supabase when configured, local JSON fallback) ---

  async function resolveAuthContext(req: any): Promise<{ user: { id: string; email: string }; token: string } | null> {
    if (!isSupabaseEnabled()) return null;
    const authHeader = req.headers?.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) return null;
    const user = await supabaseGetUser(token);
    if (!user) return null;
    return { user, token };
  }

  async function readUserDataForRequest(req: any, fallbackUid: string): Promise<PersistedUserData> {
    const auth = await resolveAuthContext(req);
    if (auth) {
      return supabaseLoadUserData(auth.user.id, auth.token);
    }
    return loadUserData(fallbackUid);
  }

  async function writeUserDataForRequest(
    req: any,
    fallbackUid: string,
    data: PersistedUserData
  ): Promise<void> {
    const auth = await resolveAuthContext(req);
    if (auth) {
      await supabaseSaveUserData(auth.user.id, auth.token, {
        settings: data.settings || {},
        representatives: data.representatives || [],
        sentEmails: data.sentEmails || [],
      });
      return;
    }
    saveUserData(fallbackUid, data);
  }

  // GET /api/auth/config — tells the frontend whether cloud login is enabled
  app.get("/api/auth/config", (_req, res) => {
    res.json({ authEnabled: isSupabaseEnabled() });
  });

  // POST /api/auth/signup — create a free account
  app.post("/api/auth/signup", async (req, res) => {
    if (!isSupabaseEnabled()) {
      return res.status(400).json({ message: "Cloud auth is not configured on this server." });
    }
    const { email, password } = req.body || {};
    if (!email || !password || typeof password !== "string" || password.length < 6) {
      return res.status(400).json({ message: "Please enter a valid email and a password of at least 6 characters." });
    }
    try {
      const session = await supabaseSignUp(String(email).trim().toLowerCase(), password);
      res.json(session);
    } catch (err: any) {
      res.status(400).json({ message: err.message || "Sign up failed" });
    }
  });

  // POST /api/auth/login — sign in to an existing account
  app.post("/api/auth/login", async (req, res) => {
    if (!isSupabaseEnabled()) {
      return res.status(400).json({ message: "Cloud auth is not configured on this server." });
    }
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ message: "Please enter your email and password." });
    }
    try {
      const session = await supabaseSignIn(String(email).trim().toLowerCase(), password);
      res.json(session);
    } catch (err: any) {
      res.status(401).json({ message: err.message || "Invalid email or password" });
    }
  });

  // GET /api/auth/me — validate active session token
  app.get("/api/auth/me", async (req, res) => {
    const auth = await resolveAuthContext(req);
    if (!auth) return res.status(401).json({ user: null });
    res.json({ user: auth.user });
  });

  // GET /api/gmail/status — check if Google OAuth is enabled and connected for this user
  app.get("/api/gmail/status", async (req, res) => {
    const oauthConfigured = isGmailOAuthConfigured();
    if (!oauthConfigured) {
      return res.json({ oauthConfigured: false, connected: false, email: "" });
    }
    const auth = await resolveAuthContext(req);
    if (!auth) {
      return res.json({ oauthConfigured: true, connected: false, email: "" });
    }
    const data = await supabaseLoadUserData(auth.user.id, auth.token);
    const hasToken = Boolean(data.settings?._gmailRefreshToken);
    res.json({
      oauthConfigured: true,
      connected: hasToken,
      email: hasToken ? data.settings?.gmailConnectedEmail || "" : "",
    });
  });

  // GET /api/gmail/auth-url — generate Google OAuth consent URL for logged-in user
  app.get("/api/gmail/auth-url", async (req, res) => {
    if (!isGmailOAuthConfigured()) {
      return res.status(400).json({ message: "Google OAuth is not configured on this server." });
    }
    const auth = await resolveAuthContext(req);
    if (!auth) {
      return res.status(401).json({ message: "Please sign in first to connect your Gmail account." });
    }
    const url = createGmailAuthUrl(auth.user.id, auth.token);
    res.json({ url });
  });

  // GET /api/gmail/callback — handle Google OAuth redirect and store refresh token privately
  app.get("/api/gmail/callback", async (req, res) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (!code || !state) {
      return res.redirect("/#/settings?gmail=error");
    }
    const session = consumeGmailOAuthState(state);
    if (!session) {
      return res.redirect("/#/settings?gmail=expired");
    }
    try {
      const tokens = await exchangeCodeForGmailTokens(code);
      if (!tokens.refreshToken) {
        return res.redirect("/#/settings?gmail=no_refresh_token");
      }
      const existing = await supabaseLoadUserData(session.userId, session.userToken);
      const mergedSettings = {
        ...(existing.settings || {}),
        _gmailRefreshToken: tokens.refreshToken,
        gmailConnectedEmail: tokens.email,
        sendMode: "gmail",
      };
      await supabaseSaveUserData(session.userId, session.userToken, {
        settings: mergedSettings,
        representatives: existing.representatives || [],
        sentEmails: existing.sentEmails || [],
      });
      res.redirect("/#/settings?gmail=connected");
    } catch (err: any) {
      console.error("[gmail-oauth] callback error:", err.message);
      res.redirect("/#/settings?gmail=error");
    }
  });

  // POST /api/gmail/disconnect — remove user's Gmail OAuth token
  app.post("/api/gmail/disconnect", async (req, res) => {
    const auth = await resolveAuthContext(req);
    if (!auth) return res.status(401).json({ message: "Not signed in" });
    const existing = await supabaseLoadUserData(auth.user.id, auth.token);
    const nextSettings = { ...(existing.settings || {}), sendMode: "mailto" };
    delete nextSettings._gmailRefreshToken;
    delete nextSettings.gmailConnectedEmail;
    await supabaseSaveUserData(auth.user.id, auth.token, {
      settings: nextSettings,
      representatives: existing.representatives || [],
      sentEmails: existing.sentEmails || [],
    });
    res.json({ ok: true });
  });

  // GET /api/user-data?uid=<id> — load everything saved for this user (never expose private tokens)
  app.get("/api/user-data", async (req, res) => {
    const uid = (req.query.uid as string) || "default";
    const data = await readUserDataForRequest(req, uid);
    const safeSettings = data.settings ? { ...data.settings } : data.settings;
    if (safeSettings && "_gmailRefreshToken" in safeSettings) {
      safeSettings.gmailConnected = Boolean(safeSettings._gmailRefreshToken);
      delete safeSettings._gmailRefreshToken;
    }
    res.json({ ...data, settings: safeSettings });
  });

  // PUT /api/user-data — save settings + reps (preserving server-side OAuth tokens)
  app.put("/api/user-data", async (req, res) => {
    const { uid, settings, representatives } = req.body;
    const userId = uid || "default";
    const existing = await readUserDataForRequest(req, userId);
    const mergedSettings = { ...(settings || {}) };
    // Never allow client to erase or overwrite private server-side Gmail refresh token
    if (existing.settings?._gmailRefreshToken) {
      mergedSettings._gmailRefreshToken = existing.settings._gmailRefreshToken;
      mergedSettings.gmailConnectedEmail = existing.settings.gmailConnectedEmail;
    }
    delete mergedSettings.gmailConnected;
    await writeUserDataForRequest(req, userId, { ...existing, settings: mergedSettings, representatives });
    res.json({ ok: true });
  });

  // POST /api/user-data/sent — record a sent email in permanent history
  app.post("/api/user-data/sent", async (req, res) => {
    const { uid, email } = req.body;
    const userId = uid || "default";
    const existing = await readUserDataForRequest(req, userId);
    const sentEmails = existing.sentEmails || [];
    // Dedup by id
    if (!sentEmails.find(e => e.id === email.id)) {
      sentEmails.push(email);
    }
    await writeUserDataForRequest(req, userId, { ...existing, sentEmails });
    res.json({ ok: true, total: sentEmails.length });
  });

  // DELETE /api/user-data/sent/:id — remove from sent history (unsend)
  app.delete("/api/user-data/sent/:id", async (req, res) => {
    const uid = (req.query.uid as string) || "default";
    const existing = await readUserDataForRequest(req, uid);
    const sentEmails = (existing.sentEmails || []).filter(e => e.id !== req.params.id);
    await writeUserDataForRequest(req, uid, { ...existing, sentEmails });
    res.json({ ok: true });
  });

  // GET /api/user-data/sent?uid=<id> — get just sent emails for this user
  app.get("/api/user-data/sent", async (req, res) => {
    const uid = (req.query.uid as string) || "default";
    const data = await readUserDataForRequest(req, uid);
    res.json(data.sentEmails || []);
  });

  // GET /api/lookup-reps?zip=10001 — look up representatives by zip code
  app.get("/api/lookup-reps", async (req, res) => {
    const { zip } = req.query;
    if (!zip || typeof zip !== "string" || !/^\d{5}$/.test(zip)) {
      return res.status(400).json({ message: "Please provide a valid 5-digit zip code" });
    }
    const result = lookupRepsByZip(zip);
    if (!result) {
      return res.status(404).json({ message: "Zip code not found in our database" });
    }
    // Enrich with nationwide state legislators + official emails when OPENSTATES_API_KEY is configured
    try {
      const stateReps = await lookupStateRepsViaOpenStates(zip);
      if (stateReps.length > 0) {
        const existingKeys = new Set(
          result.representatives.map((r: any) => (r.email || r.name || "").toLowerCase())
        );
        for (const sr of stateReps) {
          const key = (sr.email || sr.name).toLowerCase();
          if (!existingKeys.has(key)) {
            result.representatives.push(sr as any);
            existingKeys.add(key);
          }
        }
      }
    } catch {
      // Non-fatal: built-in federal + governor lookup still returns cleanly
    }
    res.json(result);
  });

  // GET /api/drafts — list email drafts
  app.get("/api/drafts", async (req, res) => {
    const { status } = req.query;
    const drafts = await storage.getEmailDrafts(status as string | undefined);
    res.json(drafts);
  });

  // GET /api/drafts/:id
  app.get("/api/drafts/:id", async (req, res) => {
    const draft = await storage.getEmailDraft(parseInt(req.params.id));
    if (!draft) return res.status(404).json({ message: "Draft not found" });
    res.json(draft);
  });

  // POST /api/drafts/:id/send — send individual emails to each recipient via user's connected Gmail OAuth (or local connector)
  app.post("/api/drafts/:id/send", async (req, res) => {
    const { recipients, personalizedBody } = req.body;
    const draft = await storage.getEmailDraft(parseInt(req.params.id));
    if (!draft) return res.status(404).json({ message: "Draft not found" });

    const toList = Array.isArray(recipients) ? recipients : [recipients];
    const body = personalizedBody || draft.body;

    // Check if logged-in user has their own Gmail OAuth refresh token saved in Supabase
    let userGmailRefreshToken = "";
    const auth = await resolveAuthContext(req);
    if (auth && isGmailOAuthConfigured()) {
      const userData = await supabaseLoadUserData(auth.user.id, auth.token);
      userGmailRefreshToken = userData.settings?._gmailRefreshToken || "";
    }

    if (isGmailOAuthConfigured() && !userGmailRefreshToken) {
      return res.status(401).json({
        message: "Please connect your Gmail account in Your Info to send emails directly, or switch to 'Open in my email app'.",
      });
    }

    const succeeded: string[] = [];
    const failed: string[] = [];

    const errors: string[] = [];
    for (const recipient of toList) {
      try {
        const result = userGmailRefreshToken
          ? await sendEmailViaUserGmail(userGmailRefreshToken, recipient, draft.subject, body)
          : sendOneEmail(recipient, draft.subject, body);
        // Check if the tool returned an error in the response
        if (result?.error) {
          console.error(`Gmail API error for ${recipient}:`, result.error);
          errors.push(`${recipient}: ${result.error}`);
          failed.push(recipient);
        } else {
          succeeded.push(recipient);
        }
      } catch (err: any) {
        const errMsg = err.stderr?.toString() || err.message || String(err);
        console.error(`Failed to send to ${recipient}:`, errMsg);
        errors.push(`${recipient}: ${errMsg}`);
        failed.push(recipient);
      }
    }

    if (succeeded.length === 0) {
      const isAuthError = errors.some(e => e.includes("UNAUTHORIZED") || e.includes("auth_required"));
      const statusCode = isAuthError ? 503 : 500;
      const message = isAuthError
        ? "Gmail authentication expired. Please reload the page and try again."
        : "Failed to send to any recipients. Make sure Gmail is connected.";
      return res.status(statusCode).json({ message, failed, errors });
    }

    const updated = await storage.updateEmailDraft(draft.id, {
      status: "sent",
      sentTo: succeeded.join(", "),
      sentAt: new Date().toISOString(),
    });

    res.json({
      ...updated,
      sendResult: {
        succeeded: succeeded.length,
        failed: failed.length,
        failedRecipients: failed,
      },
    });
  });

  // POST /api/drafts/:id/unsend — move sent email back to draft
  app.post("/api/drafts/:id/unsend", async (req, res) => {
    const draft = await storage.updateEmailDraft(parseInt(req.params.id), {
      status: "draft",
      sentTo: null,
      sentAt: null,
    });
    if (!draft) return res.status(404).json({ message: "Draft not found" });
    res.json(draft);
  });

  // PUT /api/drafts/:id — update draft content
  app.put("/api/drafts/:id", async (req, res) => {
    const draft = await storage.updateEmailDraft(parseInt(req.params.id), req.body);
    if (!draft) return res.status(404).json({ message: "Draft not found" });
    res.json(draft);
  });

  // DELETE /api/drafts/:id
  app.delete("/api/drafts/:id", async (req, res) => {
    await storage.deleteEmailDraft(parseInt(req.params.id));
    res.json({ success: true });
  });

  // POST /api/fill-form — Use Playwright to fill out a contact form
  app.post("/api/fill-form", async (req, res) => {
    const { repName, contactUrl, subject, body, userInfo } = req.body;
    if (!contactUrl || !body || !userInfo) {
      return res.status(400).json({ message: "Missing contactUrl, body, or userInfo" });
    }

    try {
      const { chromium } = require("playwright-core");
      const browser = await chromium.launch({
        executablePath: "/home/user/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome",
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
      });
      const context = await browser.newContext({
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      });
      const page = await context.newPage();

      let result: { success: boolean; message: string; submitted?: boolean } = { success: false, message: "Unknown form" };

      // --- CORNYN (no CAPTCHA - can fully submit) ---
      if (contactUrl.includes("cornyn.senate.gov")) {
        await page.goto("https://www.cornyn.senate.gov/share-opinion/", { waitUntil: "networkidle", timeout: 20000 });
        await page.waitForSelector("#form-field-name", { timeout: 10000 });

        // Map topic from category
        const topicMap: Record<string, string> = {
          "Immigration & ICE": "Immigration", "LGBTQIA+ Rights": "Criminal Justice",
          "Women's Rights": "Health Care", "Education": "Education", "Gun Violence": "Firearms",
          "Racial Justice": "Criminal Justice", "Foreign Policy & War": "Foreign Affairs",
          "Environment & Land": "Environment", "Healthcare": "Health Care",
          "Voting Rights": "Election Reform", "Labor Rights": "Labor",
          "Housing & Homelessness": "Housing", "Disability Rights": "Health Care",
        };
        const topic = topicMap[userInfo.category] || "Criminal Justice";

        await page.fill("#form-field-name", userInfo.firstName || "");
        await page.fill("#form-field-field_0b2855e", userInfo.lastName || "");
        await page.fill("#form-field-email", userInfo.email || "");
        await page.fill("#form-field-field_ecfbd0b", userInfo.phone || "");
        await page.fill("#form-field-field_4b6fd40", userInfo.address || "");
        await page.fill("#form-field-field_3c0335e", userInfo.city || "");
        // Try multiple label formats for state dropdown
        try {
          await page.selectOption("#form-field-field_562fb59", { value: "TX" }, { timeout: 3000 });
        } catch {
          try {
            await page.selectOption("#form-field-field_562fb59", { label: "Texas" }, { timeout: 3000 });
          } catch {
            await page.selectOption("#form-field-field_562fb59", "TX", { timeout: 3000 });
          }
        }
        await page.fill("#form-field-field_bff6d4a", userInfo.zip || "");
        try {
          await page.selectOption("#form-field-field_10b4eab", { label: topic }, { timeout: 3000 });
        } catch {
          try {
            await page.selectOption("#form-field-field_10b4eab", { value: topic }, { timeout: 3000 });
          } catch {
            console.log(`[fill-form] Could not select topic: ${topic}`);
          }
        }
        await page.fill("#form-field-field_e1bcf38", body);

        // Submit the form
        await page.click('button[type="submit"]');
        await page.waitForTimeout(3000);

        // Check for success message
        const pageText = await page.textContent("body");
        const isSuccess = pageText?.includes("thank") || pageText?.includes("Thank") || pageText?.includes("success") || pageText?.includes("received");
        result = { success: true, submitted: isSuccess || false, message: isSuccess ? "Form submitted successfully to Sen. Cornyn" : "Form filled and submitted (check confirmation)" };
      }

      // --- CRUZ (has reCAPTCHA - fill but don't submit) ---
      // --- DOGGETT (has hCaptcha - can't automate) ---
      // --- CASAR (has hCaptcha - can't automate) ---
      // For forms with CAPTCHA, return a message explaining the user needs to complete manually
      else if (contactUrl.includes("cruz.senate.gov") || contactUrl.includes("doggett.house.gov") || contactUrl.includes("casar.house.gov")) {
        result = {
          success: false,
          submitted: false,
          message: `${repName}'s contact form requires a CAPTCHA that can't be automated. Your message has been copied to clipboard — paste it into the form.`,
        };
      }

      await browser.close();
      res.json(result);
    } catch (err: any) {
      console.error("[fill-form] Error:", err.message);
      res.status(500).json({
        success: false,
        message: `Failed to fill form: ${err.message}`,
      });
    }
  });

  // GET /api/stats — dashboard stats
  app.get("/api/stats", async (req, res) => {
    const articles = await storage.getArticles();
    const drafts = await storage.getEmailDrafts();
    const pending = drafts.filter(d => d.status === "draft");
    const categories = [...new Set(articles.map(a => a.category))];
    const regions = [...new Set(articles.map(a => a.region))];

    // Count all-time sent emails from persistent user data (Supabase or local JSON)
    const uid = (req.query.uid as string) || "default";
    const userData = await readUserDataForRequest(req, uid);
    const allTimeSent = (userData.sentEmails || []).length;

    res.json({
      totalArticles: articles.length,
      totalDrafts: pending.length,
      totalSent: allTimeSent,
      categoriesTracked: categories.length,
      regionsAffected: regions.length,
      lastUpdated: new Date().toISOString(),
    });
  });
}
