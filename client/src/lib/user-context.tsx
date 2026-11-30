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
  sendMode: "mailto" | "gmail"; // mailto = open email client, gmail = send via API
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

// Simple user ID — derived from settings or "default"
function getUserId(settings: UserSettings): string {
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
}

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [representatives, setRepresentativesState] = useState<Representative[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [sentHistory, setSentHistory] = useState<SentEmailRecord[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInitialLoadRef = useRef(true);

  // Load saved data on mount
  useEffect(() => {
    async function loadSaved() {
      try {
        // Try loading default user first
        const res = await fetch(`${API_BASE}/api/user-data?uid=default`);
        const data = await res.json();
        let finalSettings: UserSettings | null = null;
        if (data && data.settings && data.settings.isConfigured) {
          setSettings(data.settings);
          finalSettings = data.settings;
          if (data.representatives && data.representatives.length > 0) {
            setRepresentativesState(data.representatives);
          }
          if (data.sentEmails && data.sentEmails.length > 0) {
            setSentHistory(data.sentEmails);
          }
          // Now try loading with the actual user ID (in case they have a personalized one)
          const uid = getUserId(data.settings);
          if (uid !== "default") {
            const res2 = await fetch(`${API_BASE}/api/user-data?uid=${encodeURIComponent(uid)}`);
            const data2 = await res2.json();
            if (data2 && data2.settings && data2.settings.isConfigured) {
              setSettings(data2.settings);
              finalSettings = data2.settings;
              if (data2.representatives && data2.representatives.length > 0) {
                setRepresentativesState(data2.representatives);
              }
              if (data2.sentEmails && data2.sentEmails.length > 0) {
                setSentHistory(data2.sentEmails);
              }
            }
          }
        }
        // Auto-refresh reps from server on every load so new officials/emails appear automatically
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
        // After a short delay, clear the initial load flag
        setTimeout(() => { isInitialLoadRef.current = false; }, 500);
      }
    }
    loadSaved();
  }, []);

  // Auto-save settings + reps whenever they change (debounced)
  useEffect(() => {
    if (!isLoaded || isInitialLoadRef.current) return;
    if (!settings.isConfigured) return;

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      const uid = getUserId(settings);
      fetch(`${API_BASE}/api/user-data`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, settings, representatives }),
      }).catch(err => console.error("Failed to save settings:", err));
      // Also save as default so we can find it on next cold load
      if (uid !== "default") {
        fetch(`${API_BASE}/api/user-data`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uid: "default", settings, representatives }),
        }).catch(() => {});
      }
    }, 500);
  }, [settings, representatives, isLoaded]);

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

  // Record a sent email to permanent server-side history
  const recordSentEmail = useCallback((email: SentEmailRecord) => {
    setSentHistory(prev => {
      if (prev.find(e => e.id === email.id)) return prev;
      return [...prev, email];
    });
    const uid = getUserId(settings);
    fetch(`${API_BASE}/api/user-data/sent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid, email }),
    }).catch(err => console.error("Failed to record sent email:", err));
    // Also save to default
    if (uid !== "default") {
      fetch(`${API_BASE}/api/user-data/sent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: "default", email }),
      }).catch(() => {});
    }
  }, [settings]);

  // Remove from sent history (unsend)
  const removeSentEmail = useCallback((id: string) => {
    setSentHistory(prev => prev.filter(e => e.id !== id));
    const uid = getUserId(settings);
    fetch(`${API_BASE}/api/user-data/sent/${encodeURIComponent(id)}?uid=${encodeURIComponent(uid)}`, {
      method: "DELETE",
    }).catch(err => console.error("Failed to remove sent email:", err));
    if (uid !== "default") {
      fetch(`${API_BASE}/api/user-data/sent/${encodeURIComponent(id)}?uid=default`, {
        method: "DELETE",
      }).catch(() => {});
    }
  }, [settings]);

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
