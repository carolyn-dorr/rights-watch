// Lightweight zero-dependency Supabase Auth & Postgres REST client
// Uses native Node 20 fetch() + Row Level Security with the user's own JWT.
// Requires only SUPABASE_URL and SUPABASE_ANON_KEY (SUPABASE_SERVICE_ROLE_KEY is optional).

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export function isSupabaseEnabled(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export interface SupabaseAuthResult {
  access_token: string;
  refresh_token?: string;
  needsEmailConfirmation?: boolean;
  message?: string;
  user: {
    id: string;
    email: string;
  };
}

export async function supabaseSignUp(
  email: string,
  password: string
): Promise<SupabaseAuthResult> {
  // If service role key is provided, auto-confirm the account immediately
  if (SUPABASE_SERVICE_ROLE_KEY) {
    const createRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({ email, password, email_confirm: true }),
    });
    if (!createRes.ok) {
      const errBody = await createRes.json().catch(() => ({}));
      throw new Error(
        errBody?.msg || errBody?.message || errBody?.error_description || "Could not create account"
      );
    }
    return supabaseSignIn(email, password);
  }

  // Standard public signup using only SUPABASE_ANON_KEY
  const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ email, password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.msg || data?.error_description || data?.message || "Could not create account"
    );
  }

  // If Supabase has email confirmation disabled, access_token is returned immediately
  if (data?.access_token && data?.user?.id) {
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      user: {
        id: data.user.id,
        email: data.user.email || email,
      },
    };
  }

  // Email confirmation enabled on Supabase project
  if (data?.user?.id || data?.id) {
    return {
      access_token: "",
      needsEmailConfirmation: true,
      message: "Account created! Check your email to confirm your address, then sign in.",
      user: {
        id: data.user?.id || data.id,
        email: data.user?.email || data.email || email,
      },
    };
  }

  throw new Error("Could not create account");
}

export async function supabaseSignIn(
  email: string,
  password: string
): Promise<SupabaseAuthResult> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ email, password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token || !data?.user?.id) {
    throw new Error(
      data?.error_description || data?.msg || "Invalid email or password"
    );
  }

  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    user: {
      id: data.user.id,
      email: data.user.email || email,
    },
  };
}

export async function supabaseGetUser(
  accessToken: string
): Promise<{ id: string; email: string } | null> {
  if (!accessToken || !isSupabaseEnabled()) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.id) return null;
    return { id: data.id, email: data.email || "" };
  } catch {
    return null;
  }
}

export interface StoredUserData {
  settings: any;
  representatives: any[];
  sentEmails: any[];
}

export async function supabaseLoadUserData(
  userId: string,
  accessToken: string
): Promise<StoredUserData> {
  const bearer = SUPABASE_SERVICE_ROLE_KEY || accessToken;
  const apiKey = SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY;
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/user_profiles?user_id=eq.${encodeURIComponent(userId)}&select=settings,representatives,sent_emails`,
    {
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${bearer}`,
      },
    }
  );
  if (!res.ok) {
    return { settings: null, representatives: [], sentEmails: [] };
  }
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length === 0) {
    return { settings: null, representatives: [], sentEmails: [] };
  }
  const row = rows[0];
  return {
    settings: row.settings && Object.keys(row.settings).length > 0 ? row.settings : null,
    representatives: Array.isArray(row.representatives) ? row.representatives : [],
    sentEmails: Array.isArray(row.sent_emails) ? row.sent_emails : [],
  };
}

export async function supabaseSaveUserData(
  userId: string,
  accessToken: string,
  data: StoredUserData
): Promise<void> {
  const bearer = SUPABASE_SERVICE_ROLE_KEY || accessToken;
  const apiKey = SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY;
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/user_profiles?on_conflict=user_id`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: apiKey,
        Authorization: `Bearer ${bearer}`,
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        user_id: userId,
        settings: data.settings || {},
        representatives: data.representatives || [],
        sent_emails: data.sentEmails || [],
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase save failed (${res.status}): ${errText}`);
  }
}
