# LoL Champions

A League of Legends champion explorer built to provide detailed champion information, weekly free rotations, and real-time summoner lookups.

The application combines Riot Games APIs, Data Dragon, Community Dragon, and Supabase to deliver champion data, gameplay information, and summoner statistics through a responsive interface.

**[Live Demo](https://next-league-of-legends-champions.vercel.app/)** · **[GitHub Repository](https://github.com/LucasViniciusBermudes/Next-league-of-legends-champions)**

## Features

### Champion Explorer
- Browse the complete League of Legends champion collection.
- Search champions by name.
- Filter champions by one or multiple classes.
- Filter champions by difficulty.
- View the weekly free champion rotation.

### Champion Details
- Dedicated page for each champion.
- Full champion lore and gameplay information.
- Champion attributes and playstyle details.
- Abilities with video previews.
- Skin carousel with chroma information.
- Champion-specific gameplay tips and recommended roles.

### Summoner Search
- Search players using their Riot ID (`GameName#TAG`).
- View summoner profile information and level.
- Check highest champion mastery.
- Display the player's three most recent matches.
- Pin a summoner to the header for quick access.
- Perform additional searches without replacing the pinned summoner.

### Data Management and Performance
- Supabase integration for persistent champion data.
- Automated synchronization of weekly champion rotations.
- Daily Data Dragon version synchronization.
- Server-side API requests to protect sensitive credentials.
- Data caching and revalidation to reduce unnecessary API requests.
- Local storage caching for summoner search results.

## Tech Stack

| Technology | Purpose |
|---|---|
| Next.js 16 | Full-stack React framework and App Router |
| React 19 | User interface |
| TypeScript | Static typing |
| Tailwind CSS 4 | Styling and responsive layouts |
| Supabase | PostgreSQL database and data persistence |
| Riot Games API | Summoner profiles, mastery, matches, and champion rotation |
| Data Dragon | Champion data, abilities, and assets |
| Community Dragon | Additional champion and skin information |
| Vercel | Deployment, hosting, and scheduled synchronization |

## Architecture

One of the main architectural decisions in this project is separating preloaded champion data from real-time summoner requests.

The application does not depend on the Riot Games API for regular browsing. Champion information is stored in Supabase and retrieved by the application, while summoner searches are performed in real time.

### Data Sources

| Data | Source | Update Strategy |
|---|---|---|
| Champion list, classes, and abilities | Data Dragon | Manually seeded when a new champion patch is available |
| Champion tips and recommended roles | Custom content | Managed through local Markdown files |
| Weekly free champion rotation | Riot Games API | Daily synchronization through a Vercel Cron Job |
| Data Dragon version | Data Dragon | Updated during scheduled synchronization |
| Champion lore, abilities, skins, and playstyle | Data Dragon / Community Dragon | Retrieved on champion page requests, with 24-hour revalidation |
| Summoner profiles, mastery, and matches | Riot Games API | Retrieved on demand |

### Internal API Routes

The application includes two main API endpoints:

**`GET /api/summoner?riotId=GameName%23TAG`**

Retrieves summoner information in real time:

1. Resolves the Riot ID into a PUUID.
2. Fetches the summoner profile.
3. Retrieves the highest champion mastery.
4. Fetches the three most recent matches.
5. Resolves champion IDs into champion names using Data Dragon.

Independent requests are executed in parallel to improve response time. Search results are cached in the browser's local storage.

**`GET /api/sync`**

Synchronizes the weekly free champion rotation and the latest Data Dragon version with Supabase.

The endpoint compares incoming data with existing records and only updates the database when changes are detected, avoiding unnecessary database writes.

This endpoint is scheduled to run daily through Vercel Cron Jobs.

## Database Structure

The application uses Supabase with PostgreSQL. All tables are stored in the `public` schema, with Row Level Security (RLS) enabled.

| Table | Responsibility |
|---|---|
| `champions` | Champion information, lore, difficulty, and Riot IDs |
| `champion_classes` | Champion class associations |
| `abilities` | Champion abilities, descriptions, cooldowns, and costs |
| `tips` | Custom gameplay tips for each champion |
| `champion_roles` | Recommended positions for each champion |
| `rotations` | Current weekly free champion rotation |
| `app_state` | Application-level data, including the latest Data Dragon version |

### Seed Scripts

The project includes scripts to populate and maintain the database.

**Champion data:**

```bash
npx tsx --env-file=.env.local scripts/seed.ts
```

Populates the `champions`, `champion_classes`, and `abilities` tables.

This script is not idempotent. Run it only when the tables are empty or after clearing their existing records.

**Champion tips and recommended roles:**

```bash
npx tsx --env-file=.env.local scripts/seed-tips.ts
```

Imports and updates gameplay tips and recommended roles using `scripts/tips.md`.

This script is idempotent and can be executed again whenever the Markdown content changes.

Before running the tips script for the first time, make sure the following columns exist in Supabase:

```sql
ALTER TABLE tips
ADD COLUMN IF NOT EXISTS tip TEXT;

ALTER TABLE champion_roles
ADD COLUMN IF NOT EXISTS position SMALLINT NOT NULL DEFAULT 0;
```

## Getting Started

### Prerequisites

- Node.js
- npm
- A Supabase project
- A Riot Games Developer account and API key

### 1. Clone the repository

```bash
git clone https://github.com/LucasViniciusBermudes/Next-league-of-legends-champions.git

cd Next-league-of-legends-champions

npm install
```

### 2. Configure environment variables

Create a `.env.local` file in the project root:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
RIOT_API_KEY=your-riot-api-key

# Optional
RIOT_PLATFORM=br1
CRON_SECRET=your-cron-secret
```

| Variable | Required | Description |
|---|---|---|
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-side Supabase service role key |
| `RIOT_API_KEY` | Yes | Riot Games API key |
| `RIOT_PLATFORM` | No | Riot platform identifier. Defaults to `br1` |
| `CRON_SECRET` | No | Secret used to protect the synchronization endpoint |

**Important:** The Supabase service role key and Riot API key must remain server-side. Never expose them through client-side code or commit your `.env.local` file to GitHub.

The application does not require `NEXT_PUBLIC_` environment variables for these credentials.

### 3. Set up the database

Configure the Supabase database with the tables described in the Database Structure section.

After configuring the database and environment variables, run the seed scripts to populate the champion information and custom gameplay content.

### 4. Start the development server

```bash
npm run dev
```

Open the application at:

```text
http://localhost:3000
```

## Deployment

The project is configured for deployment on Vercel.

1. Import the GitHub repository into Vercel.
2. Configure the environment variables under **Settings → Environment Variables**.
3. Deploy the application using the default Next.js build configuration.
4. Confirm that the scheduled Cron Job is configured after the first deployment.

The `vercel.json` file schedules the `/api/sync` endpoint to run once a day at 09:00 UTC.

After the first deployment, trigger the synchronization endpoint once to populate the initial champion rotation and Data Dragon version:

```text
https://your-project.vercel.app/api/sync
```

The `CRON_SECRET` environment variable should be configured to protect the synchronization endpoint.

Subsequent pushes to the main branch automatically trigger new deployments through Vercel.

## Project Structure

```text
Next-league-of-legends-champions/
├── app/
│   ├── api/
│   │   ├── summoner/
│   │   │   └── route.ts
│   │   └── sync/
│   │       └── route.ts
│   ├── champion/
│   │   └── [slug]/
│   │       ├── page.tsx
│   │       ├── AbilitiesList.tsx
│   │       ├── SkinCarousel.tsx
│   │       └── splash-position.ts
│   ├── page.tsx
│   ├── layout.tsx
│   ├── ChampionGrid.tsx
│   ├── ChampionModal.tsx
│   ├── RotationRow.tsx
│   ├── Header.tsx
│   ├── SummonerModal.tsx
│   └── summoner.ts
├── public/
├── scripts/
│   ├── seed.ts
│   ├── seed-tips.ts
│   └── tips.md
├── next.config.ts
├── vercel.json
└── package.json
```

## About

This project was developed as a practical exploration of full-stack development, API integration, database management, and server-side architecture using the Next.js ecosystem.

It combines external game data with custom content and persistent storage to create a more complete League of Legends companion experience.
