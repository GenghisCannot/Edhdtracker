# EDH Deck Tracker

A full-stack Magic: The Gathering Commander deck collection manager built with **Next.js (App Router)**, **React**, **TypeScript**, and a dual **PostgreSQL (`pg`) / local SQLite** persistent storage layer.

## Features

- **Multi-User Isolation & Instant Guest Demo**: Private collections isolated by session-backed user accounts (Email + Password, Magic Link, or 1-click Guest Demo that can be upgraded to an email account while preserving all decks).
- **Deck Dashboard**: Visual Commander art crop banners, `ACTIVE` / `INACTIVE` / `SWAP PENDING` status pills, verified card progress bars (`X / 100`), delete confirmation dialogs, and 1-click **Load Sample Decks (Urza, Edgar Markov, Helga)**.
- **Header-Level Commander Assignment**: Pick any card from the deck or search any MTG card via Scryfall to set the Commander cover banner and thumbnail.
- **Decklist Import & Segmented Export**: Paste raw text decklists (`1 Sol Ring`, `3x Swamp`), deduplicated and sorted alphabetically with batched Scryfall metadata enrichment. Export with one-click clipboard copy segmented into **All (Segmented)**, **Unverified Only**, and **Verified Only**.
- **3 Checklist View Modes & Filtering**:
  - **Small Art (Compact List)** with floating full-card hover previews
  - **Medium Cards** visual grid
  - **Actual Card Size** with a custom grid-width slider (`180px` – `320px`)
  - **Hide Verified** toggle keeping unverified and partially verified cards visible
- **Printing / Art Swapper**: Query Scryfall `unique=prints` for any card and save custom set artwork (`customArt`), which automatically carries over during physical deck transfers.
- **Cross-Deck "In Collection" Badges & Hover Popovers**: Highlights unverified cards that exist as verified copies in other decks with a `#38bdf8` sky-blue border, `In X Deck(s)` badge, and floating donor deck popover.
- **Swap / Replace a Card (e.g., Silent Clearing → Swamp)**: Live Scryfall autocomplete + preview, quantity selector (`1..qty`), smart quantity merging into existing deck entries, verified binder-return warning, and automatic Card Ownership History Log auditing.
- **3-Column Conflict Resolution Tree & Physical Transfer Tasklist**:
  - Automatic conflict detection on **Set Deck Active**
  - Dynamic SVG Bezier curve connectors between Destination Deck → Conflict Cards → Donor Strategies
  - Pins `⭐ 100% SINGLE-DECK MATCH` at top with **XOR Manual Override** to keep a deck `INTACT (PLAYABLE)` and split transfers across multiple donors
  - Sticky right-hand **Physical Transfer Tasklist** grouped by `FROM [Donor Deck]` with dual-deck audit logging and `CONFIRM ALL & ACTIVATE DECK`.

## Local Development

```bash
npm install
npm run dev
```

Without `DATABASE_URL`, the app automatically initializes a persistent SQLite database at `./data/edh-tracker.db`.

## Cloud Deployment (Vercel / Railway / Netlify + Supabase / Neon Postgres)

Set the following environment variables in your hosting provider:

```bash
DATABASE_URL="postgresql://user:password@host:5432/dbname?sslmode=require"
NEXT_PUBLIC_APP_URL="https://your-production-domain.vercel.app"
# Optional for emailed Magic Links:
RESEND_API_KEY="re_..."
EMAIL_FROM="EDH Deck Tracker <noreply@yourdomain.com>"
```

All PostgreSQL tables are created automatically on first request (`CREATE TABLE IF NOT EXISTS`) with zero manual migration steps required.
