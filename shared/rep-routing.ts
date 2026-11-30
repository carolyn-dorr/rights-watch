export type RepRole =
  | "federal"
  | "state_executive"
  | "state_legislature"
  | "education"
  | "county"
  | "city";

export const ROLE_LABELS: Record<RepRole, string> = {
  federal: "Federal",
  state_executive: "State Exec",
  state_legislature: "State Leg",
  education: "Education",
  county: "County",
  city: "City",
};

export const ROLE_BADGE_CLASSES: Record<RepRole, string> = {
  federal: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800",
  state_executive: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800",
  state_legislature: "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800",
  education: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  county: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
  city: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
};

/**
 * Infers a granular government role from an official's explicit role, title, and level.
 * Works automatically for any US ZIP-code lookup or custom-added representative.
 */
export function inferRepRole(rep: {
  role?: string;
  title?: string;
  level?: string;
}): RepRole {
  const validRoles: RepRole[] = [
    "federal",
    "state_executive",
    "state_legislature",
    "education",
    "county",
    "city",
  ];
  if (rep.role && validRoles.includes(rep.role as RepRole)) {
    return rep.role as RepRole;
  }

  const title = (rep.title || "").toLowerCase();
  const level = (rep.level || "").toLowerCase();

  // Specialized education roles (only receive education/school/student issues)
  if (
    title.includes("superintendent") ||
    title.includes("education") ||
    title.includes("school board") ||
    title.includes("school district")
  ) {
    return "education";
  }

  // Federal roles (U.S. House & U.S. Senate)
  if (
    level === "federal" ||
    title.includes("u.s. senator") ||
    title.includes("u.s. representative") ||
    title.includes("congress")
  ) {
    return "federal";
  }

  // City / municipal roles
  if (
    title.includes("mayor") ||
    title.includes("city council") ||
    title.includes("councilmember") ||
    title.includes("alderman") ||
    title.includes("municipal") ||
    title.includes("town council")
  ) {
    return "city";
  }

  // County roles
  if (
    title.includes("supervisor") ||
    title.includes("county") ||
    title.includes("commissioner") ||
    title.includes("parish") ||
    title.includes("sheriff") ||
    title.includes("district attorney")
  ) {
    return "county";
  }

  // State executive roles (Governor, Lt. Governor, Attorney General, Secretary of State)
  if (
    title.includes("governor") ||
    title.includes("attorney general") ||
    title.includes("secretary of state")
  ) {
    return "state_executive";
  }

  // State legislative roles (State Senator, Assemblymember, State Rep, Speaker, Pro Tem)
  if (
    level === "state" ||
    title.includes("state senator") ||
    title.includes("state rep") ||
    title.includes("assembly") ||
    title.includes("speaker") ||
    title.includes("pro tem") ||
    title.includes("legislat")
  ) {
    return "state_legislature";
  }

  // Fallback for generic local officials
  if (level === "local") {
    return "city";
  }

  return "federal";
}

export interface RoutingDecision {
  roles: Set<RepRole>;
  summary: string;
}

/**
 * Determines which official roles have jurisdiction over an article/draft
 * so representatives only receive emails they can actually act on.
 */
export function getRelevantRoles(article?: {
  category?: string;
  title?: string;
  summary?: string;
  isLocal?: boolean | null;
}): RoutingDecision {
  const c = (article?.category || "").toLowerCase();
  const text = `${article?.title || ""} ${article?.summary || ""}`.toLowerCase();
  const isLocal = Boolean(article?.isLocal);

  const mentionsSchools =
    c.includes("education") ||
    /\b(school|schools|student|students|title i|teacher|teachers|campus|university|college|k-12|classroom|curriculum|dept\.? of education|department of education)\b/.test(
      text
    );

  // 1. Foreign Policy & War -> Federal only (Congress/Senate)
  if (c.includes("foreign policy") || c.includes("war")) {
    return {
      roles: new Set<RepRole>(["federal"]),
      summary: "Federal only (foreign policy & war)",
    };
  }

  // 2. Immigration & ICE -> Federal; add State Executive/Legislature only if state/local sanctuary or state bill
  if (c.includes("immigration") || c.includes("ice")) {
    const isStateAction =
      isLocal ||
      /\b(state bill|legislature|sanctuary|governor|state law|california|texas)\b/.test(text);
    if (isStateAction) {
      return {
        roles: new Set<RepRole>(["federal", "state_executive", "state_legislature"]),
        summary: "Federal & State (immigration policy / state protections)",
      };
    }
    return {
      roles: new Set<RepRole>(["federal"]),
      summary: "Federal only (federal immigration enforcement)",
    };
  }

  // 3. Education -> Federal, State Exec, State Leg, AND Education officials
  if (c.includes("education")) {
    return {
      roles: new Set<RepRole>([
        "federal",
        "state_executive",
        "state_legislature",
        "education",
      ]),
      summary: "Federal, State & Education officials",
    };
  }

  // 4. Housing & Homelessness or Environment & Land -> All governing levels (except Education)
  if (c.includes("housing") || c.includes("environment") || c.includes("land")) {
    return {
      roles: new Set<RepRole>([
        "federal",
        "state_executive",
        "state_legislature",
        "county",
        "city",
      ]),
      summary: "Federal, State, County & City (local land use, housing & environment)",
    };
  }

  // 5. Healthcare or Racial Justice / Policing -> Federal, State & County (county hospitals, sheriff/jails)
  if (c.includes("healthcare") || c.includes("racial justice")) {
    const roles = new Set<RepRole>([
      "federal",
      "state_executive",
      "state_legislature",
      "county",
    ]);
    if (isLocal) roles.add("city");
    return {
      roles,
      summary: isLocal
        ? "Federal, State, County & City (local health/justice impact)"
        : "Federal, State & County (health & justice systems)",
    };
  }

  // 6. Civil rights, Voting, Guns, Women's Rights, LGBTQIA+, Disability, Labor, Press, Indigenous
  const roles = new Set<RepRole>(["federal", "state_executive", "state_legislature"]);
  if (mentionsSchools) roles.add("education");
  if (isLocal) {
    roles.add("county");
    roles.add("city");
  }

  const labelParts = ["Federal", "State"];
  if (mentionsSchools) labelParts.push("Education");
  if (isLocal) labelParts.push("County & City");

  return {
    roles,
    summary: `${labelParts.join(", ")} (${article?.category || "policy & rights"})`,
  };
}
