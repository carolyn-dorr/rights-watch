// Zero-dependency Google OAuth2 + Gmail API sender for multi-user public deployments.
// Each user connects their own Gmail account; tokens are stored privately in their
// own Supabase user_profiles row (never exposed back to the browser).

import crypto from "crypto";
import { formatEmailAsHtml } from "./email-composer";

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const APP_BASE_URL = (process.env.APP_BASE_URL || "https://rights-watch.onrender.com").replace(/\/+$/, "");

// Ephemeral in-memory state map for OAuth CSRF protection (10-min TTL)
const oauthStates = new Map<
  string,
  { userId: string; userToken: string; createdAt: number }
>();

export function isGmailOAuthConfigured(): boolean {
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
}

export function getGmailRedirectUri(): string {
  return `${APP_BASE_URL}/api/gmail/callback`;
}

export function createGmailAuthUrl(userId: string, userToken: string): string {
  // Prune expired states
  const now = Date.now();
  for (const [k, v] of oauthStates.entries()) {
    if (now - v.createdAt > 10 * 60 * 1000) oauthStates.delete(k);
  }

  const state = crypto.randomBytes(24).toString("hex");
  oauthStates.set(state, { userId, userToken, createdAt: now });

  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: getGmailRedirectUri(),
    response_type: "code",
    scope: [
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/userinfo.email",
    ].join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function consumeGmailOAuthState(
  state: string
): { userId: string; userToken: string } | null {
  const entry = oauthStates.get(state);
  if (!entry) return null;
  oauthStates.delete(state);
  if (Date.now() - entry.createdAt > 10 * 60 * 1000) return null;
  return { userId: entry.userId, userToken: entry.userToken };
}

export async function exchangeCodeForGmailTokens(code: string): Promise<{
  accessToken: string;
  refreshToken: string;
  email: string;
}> {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: getGmailRedirectUri(),
      grant_type: "authorization_code",
    }).toString(),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData?.error_description || tokenData?.error || "Failed to exchange Google OAuth code"
    );
  }

  // Fetch the user's Gmail address
  const infoRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const info = await infoRes.json().catch(() => ({}));

  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || "",
    email: info?.email || "",
  };
}

async function refreshGoogleAccessToken(refreshToken: string): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }).toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(
      data?.error_description || "Gmail session expired — please reconnect Gmail in Your Info."
    );
  }
  return data.access_token;
}

/**
 * Builds an RFC 2822 multipart/alternative MIME message with both plain text
 * and clean HTML (so source links are clickable hyperlinks) encoded as base64url.
 */
function buildRawMimeMessage(to: string, subject: string, plainBody: string): string {
  const boundary = `rw_${crypto.randomBytes(12).toString("hex")}`;
  const htmlBody = formatEmailAsHtml(plainBody);
  // RFC 2047 UTF-8 encode subject if it contains non-ASCII characters
  const encodedSubject = /[^\x20-\x7E]/.test(subject)
    ? `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`
    : subject;

  const lines = [
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(plainBody, "utf8").toString("base64"),
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(htmlBody, "utf8").toString("base64"),
    "",
    `--${boundary}--`,
  ];

  return Buffer.from(lines.join("\r\n"), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function sendEmailViaUserGmail(
  refreshToken: string,
  to: string,
  subject: string,
  body: string
): Promise<{ id?: string; error?: string }> {
  const accessToken = await refreshGoogleAccessToken(refreshToken);
  const raw = buildRawMimeMessage(to, subject, body);

  const res = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      error: data?.error?.message || `Gmail API error (${res.status})`,
    };
  }
  return { id: data.id };
}
