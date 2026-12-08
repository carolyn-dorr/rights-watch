import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useUser, type Representative } from "@/lib/user-context";
import { API_BASE } from "@/lib/queryClient";
import {
  Settings,
  User,
  Mail,
  MapPin,
  Phone,
  Check,
  Sparkles,
  Info,
  Search,
  Loader2,
  Building2,
  Globe,
  Landmark,
  ExternalLink,
} from "lucide-react";

export default function SettingsPage() {
  const { settings, updateSettings, getSignature, representatives, setRepresentatives, authEnabled, authUser } = useUser();
  const { toast } = useToast();

  const [name, setName] = useState(settings.name);
  const [email, setEmail] = useState(settings.email);
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [zip, setZip] = useState(settings.zip);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [gmailStatus, setGmailStatus] = useState<{ oauthConfigured: boolean; connected: boolean; email: string }>({
    oauthConfigured: false,
    connected: false,
    email: "",
  });
  const [gmailBusy, setGmailBusy] = useState(false);

  useEffect(() => {
    async function loadGmailStatus() {
      try {
        const token = localStorage.getItem("rw_auth_token") || "";
        const res = await fetch(`${API_BASE}/api/gmail/status`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const data = await res.json();
          setGmailStatus(data);
        }
      } catch {}
    }
    loadGmailStatus();
  }, [authUser]);

  async function handleConnectGmail() {
    if (!authUser) {
      toast({
        title: "Sign in first",
        description: "Click 'Sign In / Save Progress' in the sidebar before connecting your Gmail account.",
        variant: "destructive",
      });
      return;
    }
    setGmailBusy(true);
    try {
      const token = localStorage.getItem("rw_auth_token") || "";
      const res = await fetch(`${API_BASE}/api/gmail/auth-url`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data?.url) throw new Error(data?.message || "Could not start Google login");
      window.location.href = data.url;
    } catch (err: any) {
      toast({ title: "Gmail connection failed", description: err.message, variant: "destructive" });
      setGmailBusy(false);
    }
  }

  async function handleDisconnectGmail() {
    setGmailBusy(true);
    try {
      const token = localStorage.getItem("rw_auth_token") || "";
      await fetch(`${API_BASE}/api/gmail/disconnect`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      setGmailStatus((prev) => ({ ...prev, connected: false, email: "" }));
      updateSettings({ sendMode: "mailto" });
      toast({ title: "Gmail disconnected", description: "Switched back to opening emails in your email app." });
    } catch (err: any) {
      toast({ title: "Could not disconnect", description: err.message, variant: "destructive" });
    } finally {
      setGmailBusy(false);
    }
  }

  useEffect(() => {
    setName(settings.name);
    setEmail(settings.email);
    setAddress(settings.address);
    setPhone(settings.phone);
    setZip(settings.zip);
  }, [settings]);

  function handleSave() {
    if (!name.trim()) {
      toast({
        title: "Name required",
        description: "Please enter at least your name to personalize emails.",
        variant: "destructive",
      });
      return;
    }
    updateSettings({
      name: name.trim(),
      email: email.trim(),
      address: address.trim(),
      phone: phone.trim(),
      zip: zip.trim(),
    });
    toast({
      title: "Settings saved! ✨",
      description: "Your info will be used in all email signatures.",
    });
  }

  async function handleLookupReps() {
    const trimmedZip = zip.trim();
    if (!/^\d{5}$/.test(trimmedZip)) {
      toast({
        title: "Invalid zip code",
        description: "Please enter a valid 5-digit zip code.",
        variant: "destructive",
      });
      return;
    }

    setLookupLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/lookup-reps?zip=${trimmedZip}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Zip code not found");
      }
      const data = await res.json();
      setRepresentatives(data.representatives);
      updateSettings({
        zip: trimmedZip,
        state: data.state,
        stateName: data.stateName,
      });
      toast({
        title: `Found ${data.representatives.length} representatives! 🏛️`,
        description: `Showing reps for ${data.stateName} (${trimmedZip})`,
      });
    } catch (err: any) {
      toast({
        title: "Lookup failed",
        description: err.message || "Could not find representatives for that zip code.",
        variant: "destructive",
      });
    } finally {
      setLookupLoading(false);
    }
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border bg-gradient-to-r from-emerald-50/80 to-teal-50/50 dark:from-emerald-950/20 dark:to-teal-950/10">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">Your Info</h1>
              <span className="text-lg">⚙️</span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Set your details so emails are signed with your name & sent to your reps
            </p>
          </div>
          {settings.isConfigured && (
            <Badge variant="secondary" className="text-xs px-3 py-1 bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-400 dark:border-emerald-800">
              <Check className="w-3 h-3 mr-1" />
              Configured
            </Badge>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="p-6 max-w-2xl space-y-6">
          {/* Info Banner */}
          <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/30">
            <Info className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
            <div className="text-sm text-muted-foreground">
              <p className="font-medium text-foreground mb-1">How it works</p>
              <p>
                Enter your details below to personalize the signature on every email.
                Add your zip code to automatically find your federal and state representatives.
                When you click "Send" on a draft, it goes directly to your representatives
                from your connected Gmail account.
              </p>
            </div>
          </div>

          {/* Rep Lookup */}
          <Card className="border border-border/50 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-50/60 to-teal-50/40 dark:from-emerald-950/15 dark:to-teal-950/10 px-6 py-3 border-b border-border/50">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-500" />
                <span className="text-sm font-semibold">Find Your Representatives</span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Enter your zip code to find your senators, house rep, and governor
              </p>
            </div>
            <CardContent className="p-6 space-y-4">
              <div className="flex gap-3">
                <div className="flex-1">
                  <Input
                    data-testid="input-zip-code"
                    placeholder="e.g. 10001"
                    value={zip}
                    onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                    className="bg-accent/30 text-lg tracking-wider font-mono"
                    maxLength={5}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleLookupReps();
                    }}
                  />
                </div>
                <Button
                  data-testid="button-lookup-reps"
                  onClick={handleLookupReps}
                  disabled={lookupLoading || zip.trim().length !== 5}
                  className="bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-md gap-2 px-5"
                >
                  {lookupLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  Look Up
                </Button>
              </div>

              {/* Results */}
              {representatives.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center gap-2 mb-3">
                    <Badge variant="secondary" className="text-xs bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-400 dark:border-emerald-800">
                      {settings.stateName || "Your State"}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {representatives.length} representatives found
                    </span>
                  </div>
                  <div className="grid gap-2">
                    {representatives.map((rep, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-3 p-3 rounded-lg border border-border/60 bg-accent/20 hover:bg-accent/40 transition-colors"
                      >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          rep.level === "federal"
                            ? "bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400"
                            : "bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400"
                        }`}>
                          {rep.level === "federal" ? (
                            <Globe className="w-4 h-4" />
                          ) : (
                            <Building2 className="w-4 h-4" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium truncate">{rep.name}</span>
                            <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${
                              rep.party === "Democrat"
                                ? "bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950 dark:text-blue-400"
                                : rep.party === "Republican"
                                ? "bg-red-50 text-red-600 border-red-200 dark:bg-red-950 dark:text-red-400"
                                : "bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-950 dark:text-gray-400"
                            }`}>
                              {rep.party === "Democrat" ? "D" : rep.party === "Republican" ? "R" : "I"}
                            </Badge>
                          </div>
                          <span className="text-xs text-muted-foreground truncate block">{rep.title}</span>
                          {rep.email ? (
                            <span className="text-[10px] text-emerald-500 dark:text-emerald-400 font-mono truncate block">{rep.email}</span>
                          ) : rep.contactUrl ? (
                            <a
                              href={rep.contactUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] text-amber-500 dark:text-amber-400 hover:text-amber-600 flex items-center gap-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <ExternalLink className="w-2.5 h-2.5" /> Contact form
                            </a>
                          ) : null}
                        </div>
                        {rep.phone && (
                          <span className="text-[10px] text-muted-foreground font-mono shrink-0 hidden sm:block">
                            {rep.phone}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground pt-1">
                    Reps with emails will get direct messages. Others can be reached via their contact forms on the Drafts page.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Personal Info Form */}
          <Card className="border border-border/50">
            <div className="bg-gradient-to-r from-emerald-50/60 to-teal-50/40 dark:from-emerald-950/15 dark:to-teal-950/10 px-6 py-3 border-b border-border/50">
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-emerald-500" />
                <span className="text-sm font-semibold">Personal Details</span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Used for your email signature
              </p>
            </div>
            <CardContent className="p-6 space-y-5">
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <User className="w-4 h-4 text-muted-foreground" />
                  Full Name <span className="text-red-400">*</span>
                </label>
                <Input
                  data-testid="input-settings-name"
                  placeholder="e.g. Jane Smith"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="bg-accent/30"
                />
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Mail className="w-4 h-4 text-muted-foreground" />
                  Email Address
                </label>
                <Input
                  data-testid="input-settings-email"
                  type="email"
                  placeholder="e.g. jane@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="bg-accent/30"
                />
                <p className="text-[11px] text-muted-foreground">
                  This appears in your email signature.
                </p>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <MapPin className="w-4 h-4 text-muted-foreground" />
                  Mailing Address
                </label>
                <Input
                  data-testid="input-settings-address"
                  placeholder="e.g. 123 Main St, Apt 4, Your City, ST 10001"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="bg-accent/30"
                />
                <p className="text-[11px] text-muted-foreground">
                  Including your address shows representatives you're their constituent.
                </p>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Phone className="w-4 h-4 text-muted-foreground" />
                  Phone Number
                </label>
                <Input
                  data-testid="input-settings-phone"
                  type="tel"
                  placeholder="e.g. +1 (650) 555-1234"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="bg-accent/30"
                />
              </div>

              <Button
                data-testid="button-save-settings"
                onClick={handleSave}
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-md gap-2"
              >
                <Check className="w-4 h-4" />
                Save My Info
              </Button>
            </CardContent>
          </Card>

          {/* Send Mode */}
          <Card className="border border-border/50">
            <CardContent className="p-6">
              <div className="flex items-center gap-2 mb-3">
                <Mail className="w-4 h-4 text-blue-400" />
                <span className="text-sm font-medium">How to Send Emails</span>
              </div>
              <p className="text-xs text-muted-foreground mb-3">
                Choose how the dashboard sends emails to your representatives.
              </p>
              <div className="space-y-2">
                <button
                  onClick={() => updateSettings({ sendMode: "mailto" })}
                  className={`w-full text-left p-3 rounded-lg border transition-all ${
                    settings.sendMode !== "gmail"
                      ? "border-blue-300 bg-blue-50/50 dark:border-blue-700 dark:bg-blue-950/20"
                      : "border-border hover:border-blue-200 dark:hover:border-blue-800"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      settings.sendMode !== "gmail" ? "border-blue-500" : "border-muted-foreground/30"
                    }`}>
                      {settings.sendMode !== "gmail" && <div className="w-2 h-2 rounded-full bg-blue-500" />}
                    </div>
                    <div>
                      <span className="text-sm font-medium">Open in my email app</span>
                      <span className="text-[10px] ml-2 text-blue-500 font-medium">Recommended</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1 ml-6">
                    Opens pre-filled emails in Gmail, Outlook, Apple Mail, etc. You review and send from your own account.
                  </p>
                </button>
                <button
                  onClick={() => updateSettings({ sendMode: "gmail" })}
                  className={`w-full text-left p-3 rounded-lg border transition-all ${
                    settings.sendMode === "gmail"
                      ? "border-emerald-300 bg-emerald-50/50 dark:border-emerald-700 dark:bg-emerald-950/20"
                      : "border-border hover:border-emerald-200 dark:hover:border-emerald-800"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      settings.sendMode === "gmail" ? "border-emerald-500" : "border-muted-foreground/30"
                    }`}>
                      {settings.sendMode === "gmail" && <div className="w-2 h-2 rounded-full bg-emerald-500" />}
                    </div>
                    <span className="text-sm font-medium">Send directly via Gmail API</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1 ml-6">
                    Sends directly from your own connected Gmail account with one click.
                  </p>
                </button>

                {gmailStatus.oauthConfigured && (
                  <div className="mt-3 p-3 rounded-lg bg-accent/40 border border-border/60 flex items-center justify-between gap-3 flex-wrap">
                    {gmailStatus.connected ? (
                      <>
                        <div className="text-xs">
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">Gmail Connected</span>
                          {gmailStatus.email && (
                            <span className="text-muted-foreground ml-1.5">({gmailStatus.email})</span>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={gmailBusy}
                          onClick={handleDisconnectGmail}
                          className="h-7 text-xs"
                        >
                          Disconnect
                        </Button>
                      </>
                    ) : (
                      <>
                        <div className="text-xs text-muted-foreground">
                          {authEnabled && !authUser
                            ? "Sign in via the sidebar first, then connect your Gmail for 1-click sending."
                            : "Connect your Gmail account to send letters directly from this website."}
                        </div>
                        <Button
                          size="sm"
                          disabled={gmailBusy}
                          onClick={handleConnectGmail}
                          className="h-7 text-xs bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white"
                        >
                          {gmailBusy ? "Connecting..." : "Connect Gmail"}
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Signature Preview */}
          <Card className="border border-border/50">
            <CardContent className="p-6">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span className="text-sm font-medium">Signature Preview</span>
              </div>
              <div className="bg-accent/30 rounded-xl p-4 text-sm leading-relaxed whitespace-pre-wrap border border-border/50">
                {getSignature()}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
