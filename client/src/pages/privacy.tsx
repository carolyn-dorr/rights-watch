import { Shield } from "lucide-react";

export default function PrivacyPolicy() {
  return (
    <div className="p-6 max-w-3xl mx-auto space-y-5 text-sm leading-relaxed">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-sm">
          <Shield className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Privacy Policy</h1>
          <p className="text-xs text-muted-foreground">Rights Watch Civic Advocacy Dashboard</p>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">1. Information You Provide</h2>
        <p className="text-muted-foreground">
          When you create an account and fill out Your Info, Rights Watch stores your name, mailing
          address, ZIP code, phone number, representative list, and sent-letter log privately under
          your account in Supabase (protected by Row Level Security so only you can access your data).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">2. How We Use Google / Gmail Permissions</h2>
        <p className="text-muted-foreground">
          If you choose to connect your Gmail account, Rights Watch requests only the
          <code> gmail.send</code> and <code>userinfo.email</code> scopes. We use this permission
          exclusively to send constituent emails that you explicitly click to send to your elected
          representatives. Rights Watch never reads your inbox, never accesses your contacts, never
          sends emails automatically without your click, and never sells or shares your data with
          third parties.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">3. Revoking Access & Deleting Data</h2>
        <p className="text-muted-foreground">
          You can disconnect your Gmail account at any time in <strong>Your Info</strong> (which
          immediately deletes your stored OAuth token) or revoke access directly in your Google
          Account security settings.
        </p>
      </section>
    </div>
  );
}
