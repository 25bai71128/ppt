# CHAKRAVYUH-27 Hackathon Portal

The CHAKRAVYUH-27 portal helps teams register for the hackathon, review challenge briefs, choose a problem statement, submit a presentation deck, and follow its review status.

## What participants can do

- Browse published challenge domains and problem statements before signing in.
- Register a team as its leader, verify the leader's email, and manage a roster of 2–4 people.
- Select one published problem statement for the team. Selection is final once confirmed.
- Upload a `.pptx` or `.pdf` deck (up to 25 MB) and view its submission status and versions.
- See registration and submission windows in the event's configured timezone.

Organisers have a separate admin area for managing challenge content, reviewing submissions, and administering the event.

## Tech stack

- Next.js 16 (App Router), React 19, and TypeScript
- Supabase Auth, Postgres, and private Storage
- Tailwind CSS 4

## Run locally

### Prerequisites

- Node.js 20.9 or newer
- npm
- A Supabase project

### Setup

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Create a local environment file from the example:

   ```bash
   cp .env.example .env.local
   ```

   On Windows PowerShell, use `Copy-Item .env.example .env.local`.

3. Set the Supabase project URL and publishable/anon key in `.env.local`. Set the server-only service role key for server-side upload validation and administrative operations. **Never expose the service role key in a `NEXT_PUBLIC_*` variable or commit it.**

4. Apply the SQL migrations in `supabase/migrations/` to your Supabase project in filename order. They create the database objects and private submission storage configuration required by the app.

5. In Supabase Auth, set the local Site URL and allow the app's auth callback URL (`http://localhost:3000/auth/callback`). For deployment, configure the equivalent production origin.

6. Start the development server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL used by the app. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase publishable/anon key. Safe for the browser when database access is protected by RLS. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side operations | Service role credential for trusted server operations. Keep secret and server-only. |
| `APP_BASE_URL` | Recommended | Canonical app origin used for origin checks and auth redirects. Defaults to `http://localhost:3000`. |
| `CLAMAV_HOST`, `CLAMAV_PORT` | Optional | Host and TCP port of a ClamAV `clamd` scanner. Configure both to scan uploads. |
| `CLAMAV_TIMEOUT_MS` | Optional | ClamAV scan timeout in milliseconds; defaults to `15000`. |
| `ALLOW_UNSCANNED_UPLOADS` | Optional | Controls whether uploads may proceed without a scanner. Keep disabled in production unless organisers have explicitly approved the risk in writing. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Optional | Cloudflare Turnstile site and server keys; configure together to enable CAPTCHA. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional | Upstash Redis REST credentials for shared rate limiting. The app uses a Postgres fallback when these are unset. |
| `CRON_SECRET` | For cleanup job | Secret used to authorize `/api/cron/cleanup-orphans`. |

Use `.env.example` as the source of truth for variable names and keep `.env.local` out of version control.

## Useful commands

| Command | Description |
| --- | --- |
| `npm run dev` | Run the local development server. |
| `npm run build` | Create a production build. |
| `npm run start` | Serve the production build locally. |
| `npm run typecheck` | Run the TypeScript compiler without emitting files. |
| `npm run lint` | Run ESLint. |
| `npm test` | Run unit tests. |
| `npm run test:staging` | Run staging tests (requires the staging test configuration and credentials). |

## Project layout

```text
src/
  app/                 Pages, layouts, and API routes
  components/          Shared interface components
  lib/                 Application, Supabase, upload, and security helpers
supabase/migrations/   Ordered database migrations
tests/
  unit/                Unit tests
  staging/             Staging integration tests
```

## Deployment notes

- Set all production environment variables in the hosting provider; use the production origin for `APP_BASE_URL` and Supabase Auth redirects.
- Apply every migration before serving traffic, and verify database RLS policies and private Storage configuration in the target Supabase project.
- Configure and verify a reachable ClamAV scanner before accepting production uploads. Do not enable unscanned uploads without written organiser approval.
- Configure the cleanup endpoint's `CRON_SECRET` in the deployment and use that same secret in its scheduled request.
- Keep server-only credentials out of client bundles, logs, screenshots, and source control.

## Event rules and privacy

The portal's participant-facing eligibility rules and privacy notice are available at `/terms` and `/privacy`. Refer to those pages for the current event policies; organisers should confirm event settings and deadlines before launch.
