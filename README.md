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

## Privacy Note

Your personal info and sent email history are stored locally on disk under `data/` (excluded via `.gitignore`) and are never committed to the repository.
