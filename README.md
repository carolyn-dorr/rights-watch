# Rights Watch

A human rights monitoring and civic advocacy dashboard that tracks global, national, and local human rights news every 5 minutes, maps incidents worldwide, and auto-drafts constituent letters to your elected representatives.

## Features

- **Live Human Rights News Feed:** Polls 20+ reputable news and rights-focused RSS feeds every 5 minutes, filtering out entertainment, sports, and political gossip to focus on actionable human rights violations, policy threats, and legislation.
- **Interactive Incident Map:** Visualizes reported issues across regions with category filters and source links.
- **Role-Aware Email Routing:** Automatically classifies officials by role (**Federal**, **State Executive**, **State Legislature**, **Education**, **County**, and **City**) and routes each draft only to representatives with actual jurisdiction over that issue (for example, education officials only receive school/education issues, city councils only receive local housing/environment/municipal issues, and foreign policy goes to federal lawmakers only).
- **ZIP Code Representative Lookup:** Enter your ZIP code in **Your Info** to automatically look up your federal, state, and local representatives.
- **One-Click Sending & Web Form Helper:** Defaults to opening pre-filled letters in your own email app (`mailto:`), plus one-click **Copy & Open Form** buttons for representatives who only accept web contact forms.
- **Persistent Sent History:** Saves your profile, representatives, and all-time sent email history locally in `data/` (gitignored) so you never accidentally resend a letter.

## Getting Started

### Prerequisites

- Node.js 20+
- npm

### Run Locally

```bash
npm install --legacy-peer-deps
npm run dev
```

Or build and run in production mode:

```bash
npm install --legacy-peer-deps
npm run build
NODE_ENV=production PORT=8000 node dist/index.cjs
```

Then open `http://localhost:8000` in your browser.

### Personalize for Your Location

1. Open **Your Info** in the left sidebar.
2. Enter your 5-digit ZIP code and click **Look Up Reps**.
3. Fill in your name, address, email, and phone number for your constituent signature, then save.
4. Keep **How to Send Emails** set to **Open in my email app** (default) to send directly from your own email client.

## Deploy for Free as a Public Website (Supabase + Render)

You can host Rights Watch as a free, multi-user public website where anyone can create an account, enter their ZIP code, look up their representatives, and save their profile and sent history across visits:

1. **Create a free database + login on [Supabase](https://supabase.com):**
   - Create a new free project.
   - Open **SQL Editor** and run the contents of `supabase-schema.sql` (creates the `user_profiles` table with Row Level Security).
   - Copy your **Project URL**, **anon public key**, and **service_role key** from **Settings → API**.
2. **(Optional) Get a free [OpenStates / Plural](https://open.pluralpolicy.com/accounts/profile/) API key:**
   - Enables automatic lookup of State Senators and State Representatives (with official emails) for every U.S. ZIP code, in addition to the built-in U.S. Congress & Governor database.
3. **Deploy for free on [Render](https://render.com):**
   - Click **New → Blueprint** (or **New → Web Service**) and connect this GitHub repo (`render.yaml` is pre-configured for the Free tier).
   - Add environment variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `OPENSTATES_API_KEY`.
   - Deploy — Render gives you a live `https://<your-app>.onrender.com` URL where anyone can sign up and save their progress.

## Privacy Note

Your personal info and sent email history are stored locally on disk under `data/` (excluded via `.gitignore`) and are never committed to the repository.
