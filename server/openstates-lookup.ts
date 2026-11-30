// Free nationwide state-legislator lookup via Zippopotam.us (free geocoder)
// + OpenStates / Plural API v3 (free tier when OPENSTATES_API_KEY is set).

export interface LookedUpRep {
  name: string;
  title: string;
  email: string;
  contactUrl: string;
  phone: string;
  party: string;
  level: "federal" | "state" | "local";
  role?: string;
}

const geoCache = new Map<string, { lat: number; lng: number; city: string; state: string }>();
const stateRepsCache = new Map<string, { reps: LookedUpRep[]; fetchedAt: number }>();

async function geocodeZip(
  zip: string
): Promise<{ lat: number; lng: number; city: string; state: string } | null> {
  if (geoCache.has(zip)) return geoCache.get(zip)!;
  try {
    const res = await fetch(`https://api.zippopotam.us/us/${encodeURIComponent(zip)}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const place = data?.places?.[0];
    if (!place) return null;
    const result = {
      lat: parseFloat(place.latitude),
      lng: parseFloat(place.longitude),
      city: place["place name"] || "",
      state: place["state abbreviation"] || "",
    };
    if (Number.isFinite(result.lat) && Number.isFinite(result.lng)) {
      geoCache.set(zip, result);
      return result;
    }
    return null;
  } catch {
    return null;
  }
}

export async function lookupStateRepsViaOpenStates(
  zip: string
): Promise<LookedUpRep[]> {
  const apiKey = process.env.OPENSTATES_API_KEY || "";
  if (!apiKey) return [];

  const cached = stateRepsCache.get(zip);
  if (cached && Date.now() - cached.fetchedAt < 24 * 60 * 60 * 1000) {
    return cached.reps;
  }

  const geo = await geocodeZip(zip);
  if (!geo) return [];

  try {
    const url = `https://v3.openstates.org/people.geo?lat=${geo.lat}&lng=${geo.lng}&include=offices`;
    const res = await fetch(url, {
      headers: { "X-API-KEY": apiKey },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const people = Array.isArray(data?.results) ? data.results : [];

    const reps: LookedUpRep[] = [];
    for (const p of people) {
      const roleObj = p.current_role || {};
      const chamber = (roleObj.org_classification || "").toLowerCase();
      // Only include state legislature (federal Congress is already in built-in reps-data.json)
      if (chamber !== "upper" && chamber !== "lower") continue;
      const juris = (p.jurisdiction?.classification || "").toLowerCase();
      if (juris === "country") continue;

      const district = roleObj.district ? `District ${roleObj.district}` : "";
      const titleBase = roleObj.title || (chamber === "upper" ? "State Senator" : "State Representative");
      const title = [geo.state, titleBase, district].filter(Boolean).join(" ");

      const offices = Array.isArray(p.offices) ? p.offices : [];
      const phone = offices.find((o: any) => o.voice)?.voice || "";
      const contactUrl =
        (Array.isArray(p.links) && p.links[0]?.url) || p.openstates_url || "";

      const rawParty = (p.party || "").toLowerCase();
      const party = rawParty.includes("democrat")
        ? "Democrat"
        : rawParty.includes("republican")
          ? "Republican"
          : p.party || "";

      reps.push({
        name: p.name || "State Legislator",
        title,
        email: p.email || "",
        contactUrl,
        phone,
        party,
        level: "state",
        role: "state_legislature",
      });
    }

    stateRepsCache.set(zip, { reps, fetchedAt: Date.now() });
    return reps;
  } catch {
    return [];
  }
}
