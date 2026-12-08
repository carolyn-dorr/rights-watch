import { Switch, Route, Router, Link, useLocation } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { useState, useEffect } from "react";
import { UserProvider, useUser } from "@/lib/user-context";
import {
  Globe,
  Mail,
  SendHorizonal,
  MapPin,
  Heart,
  Moon,
  Sun,
  Shield,
  Leaf,
  Settings,
  AlertCircle,
  LogIn,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Dashboard from "./pages/dashboard";
import EmailDrafts from "./pages/email-drafts";
import SentEmails from "./pages/sent-emails";
import LocalPolitics from "./pages/local-politics";
import SettingsPage from "./pages/settings";
import PrivacyPolicy from "./pages/privacy";
import NotFound from "./pages/not-found";

function Navigation() {
  const [location] = useLocation();
  const { settings, authEnabled, authUser, login, signup, logout } = useUser();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [dark, setDark] = useState(() =>
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);
    try {
      if (authMode === "signup") {
        await signup(authEmail, authPassword);
      } else {
        await login(authEmail, authPassword);
      }
      setShowAuthModal(false);
      setAuthEmail("");
      setAuthPassword("");
    } catch (err: any) {
      setAuthError(err.message || "Authentication failed");
    } finally {
      setAuthLoading(false);
    }
  }

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const links = [
    { href: "/", icon: Globe, label: "Global News", emoji: "🌍" },
    { href: "/drafts", icon: Mail, label: "Email Drafts", emoji: "💌" },
    { href: "/sent", icon: SendHorizonal, label: "Sent Emails", emoji: "✨" },
    { href: "/local", icon: MapPin, label: "Local Politics", emoji: "🏡" },
    { href: "/settings", icon: Settings, label: "Your Info", emoji: "⚙️" },
  ];

  return (
    <aside className="w-64 h-screen flex flex-col border-r border-border bg-sidebar text-sidebar-foreground shrink-0">
      {/* Logo */}
      <div className="p-5 border-b border-border">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-md">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-base tracking-tight gradient-text">
              Rights Watch
            </h1>
            <p className="text-[11px] text-muted-foreground leading-tight">
              stay informed, take action
            </p>
          </div>
        </div>
      </div>

      {/* Nav links */}
      <nav className="flex-1 p-3 space-y-1">
        {links.map((link) => {
          const isActive =
            location === link.href ||
            (link.href !== "/" && location.startsWith(link.href));
          const Icon = link.icon;
          const needsSetup = link.href === "/settings" && !settings.isConfigured;
          return (
            <Link key={link.href} href={link.href}>
              <div
                data-testid={`nav-${link.label.toLowerCase().replace(/\s/g, "-")}`}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium cursor-pointer transition-all ${
                  isActive
                    ? "bg-gradient-to-r from-emerald-500/12 to-teal-500/8 text-primary border border-emerald-200/50 dark:border-emerald-800/30"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <span className="text-base">{link.emoji}</span>
                <Icon className="w-4 h-4" />
                <span>{link.label}</span>
                {isActive && (
                  <Leaf className="w-3 h-3 ml-auto text-emerald-500 sparkle" />
                )}
                {needsSetup && !isActive && (
                  <AlertCircle className="w-3.5 h-3.5 ml-auto text-amber-500" />
                )}
              </div>
            </Link>
          );
        })}
      </nav>

      {/* Bottom section */}
      <div className="p-4 border-t border-border space-y-3">
        {/* Cloud account login/status when Supabase auth is enabled */}
        {authEnabled && (
          authUser ? (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/50 dark:border-emerald-800/40">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">Signed in</div>
                <div className="text-[11px] text-muted-foreground truncate">{authUser.email}</div>
              </div>
              <button
                onClick={logout}
                title="Sign out"
                className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <Button
              size="sm"
              onClick={() => { setAuthMode("signup"); setAuthError(""); setShowAuthModal(true); }}
              className="w-full h-8 text-xs gap-1.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In / Save Progress
            </Button>
          )
        )}

        {/* User info */}
        {settings.isConfigured && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-accent/50">
            <div className="w-5 h-5 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center">
              <span className="text-[9px] text-white font-bold">
                {settings.name.charAt(0).toUpperCase()}
              </span>
            </div>
            <span className="text-xs text-muted-foreground truncate">
              {settings.name}
            </span>
          </div>
        )}

        {/* Live indicator */}
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-accent/50">
          <div className="w-2 h-2 rounded-full bg-emerald-400 live-dot" />
          <span className="text-xs text-muted-foreground">
            Live monitoring active
          </span>
        </div>

        {/* Theme toggle */}
        <button
          data-testid="button-theme-toggle"
          onClick={() => setDark(!dark)}
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-muted-foreground hover:bg-accent transition-colors w-full"
        >
          {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          {dark ? "Light mode" : "Dark mode"}
        </button>

        {/* Attribution & Privacy */}
        <div className="flex items-center justify-between px-3 text-[10px] text-muted-foreground/60">
          <div className="flex items-center gap-1.5">
            <Heart className="w-3 h-3 text-rose-400" />
            <span>made with love & rage</span>
          </div>
          <Link href="/privacy" className="hover:underline">
            Privacy
          </Link>
        </div>
      </div>

      {/* Sign In / Create Free Account Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-card text-card-foreground border border-border rounded-2xl max-w-sm w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold mb-1">
              {authMode === "signup" ? "Create a Free Account" : "Welcome Back"}
            </h2>
            <p className="text-xs text-muted-foreground mb-4">
              Save your ZIP code, representatives, and sent email history across visits.
            </p>
            <form onSubmit={handleAuthSubmit} className="space-y-3">
              <div>
                <label className="text-xs font-medium block mb-1">Email</label>
                <Input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium block mb-1">Password</label>
                <Input
                  type="password"
                  required
                  minLength={6}
                  placeholder="At least 6 characters"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                />
              </div>
              {authError && (
                <p className="text-xs text-red-500">{authError}</p>
              )}
              <Button
                type="submit"
                disabled={authLoading}
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white"
              >
                {authLoading ? "Please wait..." : authMode === "signup" ? "Create Account" : "Sign In"}
              </Button>
            </form>
            <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => { setAuthMode(authMode === "signup" ? "login" : "signup"); setAuthError(""); }}
                className="text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                {authMode === "signup" ? "Already have an account? Sign in" : "Need an account? Sign up"}
              </button>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

function AppLayout() {
  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Navigation />
      <main className="flex-1 overflow-y-auto">
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/drafts" component={EmailDrafts} />
          <Route path="/sent" component={SentEmails} />
          <Route path="/local" component={LocalPolitics} />
          <Route path="/settings" component={SettingsPage} />
          <Route path="/privacy" component={PrivacyPolicy} />
          <Route component={NotFound} />
        </Switch>
      </main>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <UserProvider>
        <Router hook={useHashLocation}>
          <AppLayout />
        </Router>
        <Toaster />
      </UserProvider>
    </QueryClientProvider>
  );
}

export default App;
