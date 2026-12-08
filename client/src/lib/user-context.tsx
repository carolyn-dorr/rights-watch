import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { API_BASE } from "@/lib/queryClient";

export interface Representative {
  name: string;
  title: string;
  contactUrl: string;
  email?: string;
  phone: string;
  party: string;
  level: "federal" | "state" | "local";
  role?: string;
}

export interface SentEmailRecord {
  id: string;
  subject: string;
  body: string;
  sentTo: string;
  sentAt: string;
  articleId: number;
  tone: string;
}

export interface UserSettings {
  name: string;
  email: string;
  address: string;
  phone: string;
  zip: string;
  state: string;
  stateName: string;
  isConfigured: boolean;
  sendMode: "mailto" | "gmail";
}

export interface AuthUser {
  id: string;
  email: string;
}

const DEFAULT_SETTINGS: UserSettings = {
  name: "",
  email: "",
  address: "",
  phone: "",
  zip: "",
  state: "",
  stateName: "",
  isConfigured: false,
  sendMode: "mailto",
};

const AUTH_TOKEN_KEY = "rw_auth_token";
const AUTH_USER_KEY = "rw_auth_user";

function getUserId(settings: UserSettings, authUser: AuthUser | null): string {
  if (authUser?.id) return authUser.id;
  if (settings.email) return settings.email.replace(/[^a-zA-Z0-9]/g, "_");
  if (settings.zip) return `zip_${settings.zip}`;
  return "default";
}

interface UserContextValue {
  settings: UserSettings;
  updateSettings: (updates: Partial<UserSettings>) => void;
  getSignature: () => string;
  representatives: Representative[];
  setRepresentatives: (reps: Representative[]) => void;
  showSettings: boolean;
  setShowSettings: (show: boolean) => void;
  sentHistory: SentEmailRecord[];
  recordSentEmail: (email: SentEmailRecord) => void;
  removeSentEmail: (id: string) => void;
  isLoaded: boolean;
  authEnabled: boolean;
  authUser: AuthUser | null;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [representatives, setRepresentativesState] = useState<Representative[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [sentHistory, setSentHistory] = useState<SentEmailRecord[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authToken, setAuthToken] = useState<string>(() => {
    try { return localStorage.getItem(AUTH_TOKEN_KEY) || ""; } catch { return ""; }
  });
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => {
    try {
      const raw = localStorage.getItem(AUTH_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });

  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInitialLoadRef = useRef(true);

  const authHeaders = useCallback((tokenOverride?: string): Record<string, string> => {
    const t = tokenOverride !== undefined ? tokenOverride : authToken;
    return t ? { Authorization: `Bearer ${t}` } : {};
  }, [authToken]);

  const loadUserProfile = useCallback(async (token: string, user: AuthUser | null, cloudAuthOn: boolean) => {
    isInitialLoadRef.current = true;
    try {
      // If cloud auth is enabled and user is NOT logged in, keep clean guest state
      if (cloudAuthOn && !token) {
        setSettings(DEFAULT_SETTINGS);
        setRepresentativesState([]);
        setSentHistory([]);
        return;
      }

      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/api/user-data?uid=default`, { headers });
      const data = await res.json();
      let finalSettings: UserSettings | null = null;

      if (data && data.settings && data.settings.isConfigured) {
        setSettings(data.settings);
        finalSettings = data.settings;
        setRepresentativesState(data.representatives || []);
        setSentHistory(data.sentEmails || []);

        if (!cloudAuthOn) {
          const uid = getUserId(data.settings, user);
          if (uid !== "default") {
            const res2 = await fetch(`${API_BASE}/api/user-data?uid=${encodeURIComponent(uid)}`);
            const data2 = await res2.json();
            if (data2 && data2.settings && data2.settings.isConfigured) {
              setSettings(data2.settings);
              finalSettings = data2.settings;
              if (data2.representatives?.length) setRepresentativesState(data2.representatives);
              if (data2.sentEmails?.length) setSentHistory(data2.sentEmails);
            }
          }
        }
      } else {
        setSettings(DEFAULT_SETTINGS);
        setRepresentativesState([]);
        setSentHistory(data?.sentEmails || []);
      }

      // Auto-refresh reps from server if ZIP is configured
      if (finalSettings && finalSettings.zip) {
        try {
          const refresh = await fetch(`${API_BASE}/api/lookup-reps?zip=${encodeURIComponent(finalSettings.zip)}`);
          if (refresh.ok) {
            const refreshData = await refresh.json();
            if (refreshData?.representatives?.length) {
              setRepresentativesState(refreshData.representatives);
            }
          }
        } catch (e) {
          console.error("Rep auto-refresh failed:", e);
        }
      }
    } catch (err) {
      console.error("Failed to load saved user data:", err);
    } finally {
      setIsLoaded(true);
      setTimeout(() => { isInitialLoadRef.current = false; }, 500);
    }
  }, []);

  // Initialize auth config + load saved data on mount
  useEffect(() => {
    async function init() {
      let cloudAuthOn = false;
      try {
        const cfgRes = await fetch(`${API_BASE}/api/auth/config`);
        const cfg = await cfgRes.json();
        cloudAuthOn = Boolean(cfg?.authEnabled);
        setAuthEnabled(cloudAuthOn);
      } catch {
        cloudAuthOn = false;
      }

      let validToken = authToken;
      let validUser = authUser;
      if (cloudAuthOn && validToken) {
        try {
          const meRes = await fetch(`${API_BASE}/api/auth/me`, {
            headers: { Authorization: `Bearer ${validToken}` },
          });
          if (meRes.ok) {
            const meData = await meRes.json();
            validUser = meData.user;
            setAuthUser(validUser);
            localStorage.setItem(AUTH_USER_KEY, JSON.stringify(validUser));
          } else {
            validToken = "";
            validUser = null;
            setAuthToken("");
            setAuthUser(null);
            localStorage.removeItem(AUTH_TOKEN_KEY);
            localStorage.removeItem(AUTH_USER_KEY);
          }
        } catch {
          // Keep current state on transient network error
        }
      }

      await loadUserProfile(validToken, validUser, cloudAuthOn);
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-save settings + reps whenever they change (debounced)
  useEffect(() => {
    if (!isLoaded || isInitialLoadRef.current) return;
    if (!settings.isConfigured) return;
    if (authEnabled && !authToken) return;

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      const uid = getUserId(settings, authUser);
      fetch(`${API_BASE}/api/user-data`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ uid, settings, representatives }),
      }).catch(err => console.error("Failed to save settings:", err));

      if (!authEnabled && uid !== "default") {
        fetch(`${API_BASE}/api/user-data`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uid: "default", settings, representatives }),
        }).catch(() => {});
      }
    }, 500);
  }, [settings, representatives, isLoaded, authEnabled, authToken, authUser, authHeaders]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || "Login failed");
    setAuthToken(data.access_token);
    setAuthUser(data.user);
    try {
      localStorage.setItem(AUTH_TOKEN_KEY, data.access_token);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
    } catch {}
    await loadUserProfile(data.access_token, data.user, true);
  }, [loadUserProfile]);

  const signup = useCallback(async (email: string, password: string) => {
    const res = await fetch(`${API_BASE}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || "Sign up failed");
    if (data.needsEmailConfirmation) {
      throw new Error(data.message || "Check your email to confirm your account, then sign in.");
    }
    setAuthToken(data.access_token);
    setAuthUser(data.user);
    try {
      localStorage.setItem(AUTH_TOKEN_KEY, data.access_token);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
    } catch {}
    await loadUserProfile(data.access_token, data.user, true);
  }, [loadUserProfile]);

  const logout = useCallback(() => {
    setAuthToken("");
    setAuthUser(null);
    setSettings(DEFAULT_SETTINGS);
    setRepresentativesState([]);
    setSentHistory([]);
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(AUTH_USER_KEY);
    } catch {}
  }, []);

  const updateSettings = useCallback((updates: Partial<UserSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...updates,
      isConfigured: true,
    }));
  }, []);

  const setRepresentatives = useCallback((reps: Representative[]) => {
    setRepresentativesState(reps);
  }, []);

  const getSignature = useCallback(() => {
    if (!settings.isConfigured || !settings.name) {
      return "[Your Name]\n[Your Address]\n[Your Email]\n[Your Phone]";
    }
    const parts = [`Sincerely,\n${settings.name}`];
    if (settings.address) parts.push(settings.address);
    if (settings.email) parts.push(settings.email);
    if (settings.phone) parts.push(settings.phone);
    return parts.join("\n");
  }, [settings]);

  const recordSentEmail = useCallback((email: SentEmailRecord) => {
    setSentHistory(prev => {
      if (prev.find(e => e.id === email.id)) return prev;
      return [...prev, email];
    });
    if (authEnabled && !authToken) return;
    const uid = getUserId(settings, authUser);
    fetch(`${API_BASE}/api/user-data/sent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ uid, email }),
    }).catch(err => console.error("Failed to record sent email:", err));
    if (!authEnabled && uid !== "default") {
      fetch(`${API_BASE}/api/user-data/sent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: "default", email }),
      }).catch(() => {});
    }
  }, [settings, authEnabled, authToken, authUser, authHeaders]);

  const removeSentEmail = useCallback((id: string) => {
    setSentHistory(prev => prev.filter(e => e.id !== id));
    if (authEnabled && !authToken) return;
    const uid = getUserId(settings, authUser);
    fetch(`${API_BASE}/api/user-data/sent/${encodeURIComponent(id)}?uid=${encodeURIComponent(uid)}`, {
      method: "DELETE",
      headers: authHeaders(),
    }).catch(err => console.error("Failed to remove sent email:", err));
    if (!authEnabled && uid !== "default") {
      fetch(`${API_BASE}/api/user-data/sent/${encodeURIComponent(id)}?uid=default`, {
        method: "DELETE",
      }).catch(() => {});
    }
  }, [settings, authEnabled, authToken, authUser, authHeaders]);

  return (
    <UserContext.Provider
      value={{
        settings,
        updateSettings,
        getSignature,
        representatives,
        setRepresentatives,
        showSettings,
        setShowSettings,
        sentHistory,
        recordSentEmail,
        removeSentEmail,
        isLoaded,
        authEnabled,
        authUser,
        login,
        signup,
        logout,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser must be used within UserProvider");
  return ctx;
}
