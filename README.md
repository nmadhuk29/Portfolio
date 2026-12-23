# madhu.edit

Portfolio for N Madhu Kumar at [nmadhukumar.com](https://nmadhukumar.com). It has two halves:

- **The public site**: the home page and an interactive Drawing Room at `/room`. This is what visitors see.
- **The Studio**: a private editor at [studio.nmadhukumar.com](https://studio.nmadhukumar.com) where the owner changes every word, image and video on the site, on a live preview, without touching code.

"madhu.edit" is the brand name only; it is not a website.

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Prisma 7 on PostgreSQL, Auth.js v5, Zod 4, Zustand. Hosting: Cloudflare Workers (public site), Vercel (Studio), Cloudflare R2 (media). Package manager: pnpm 11. Node 20 LTS or newer.

## Contents

1. [The big picture](#1-the-big-picture)
2. [One codebase, two websites](#2-one-codebase-two-websites)
3. [How content is stored](#3-how-content-is-stored)
4. [From an edit to the live site](#4-from-an-edit-to-the-live-site)
5. [How uploads work](#5-how-uploads-work)
6. [How the public site stays fast](#6-how-the-public-site-stays-fast)
7. [Sign-in and security](#7-sign-in-and-security)
8. [Folder by folder](#8-folder-by-folder)
9. [Where to change what](#9-where-to-change-what)
10. [Run it locally](#10-run-it-locally)
11. [Checks](#11-checks)
12. [Deploying](#12-deploying)
13. [Rules that keep it working](#13-rules-that-keep-it-working)
14. [Further reading](#14-further-reading)

---

## 1. The big picture

Visitors and the owner use different addresses, served by different hosts, but everything reads from **one PostgreSQL database** and every image comes from **one R2 bucket**.

```mermaid
flowchart TB
    V(["Visitor"]) --> W
    O(["Owner"]) --> S

    subgraph CF["Cloudflare"]
        W["Public site<br/>nmadhukumar.com<br/>(Worker, cached, read-only)"]
        C[("Page cache<br/>R2 + D1")]
        H["Hyperdrive<br/>(database connection pool)"]
        M[("R2 bucket 'images'<br/>media.nmadhukumar.com")]
    end

    subgraph VC["Vercel"]
        S["Studio<br/>studio.nmadhukumar.com<br/>(sign-in, edit, publish)"]
    end

    DB[("PostgreSQL<br/>all content")]

    W <--> C
    W --> H --> DB
    S --> DB
    S -- "signed upload URL" --> O
    O -- "file goes straight to R2" --> M
    S -- "after publish: clear cache" --> W
    W -. "pages show images from" .-> M
```

| Part        | Address                  | Hosted on                | Does                                                          |
| ----------- | ------------------------ | ------------------------ | ------------------------------------------------------------- |
| Public site | `nmadhukumar.com`        | Cloudflare Worker        | Shows the published content. Never writes to the database.    |
| Studio      | `studio.nmadhukumar.com` | Vercel                   | Sign-in, editing, saving drafts, uploads, publishing.         |
| Media       | `media.nmadhukumar.com`  | Cloudflare R2 (`images`) | Stores and serves every uploaded image, video and document.   |
| Database    | (private)                | PostgreSQL host          | Holds all content, the owner account, sessions, activity log. |

**Why two hosts?** The Studio originally ran inside the Cloudflare Worker too. Saving and rendering the editor regularly went over the Worker's few-millisecond CPU limit (Cloudflare error **1102**). Moving the Studio to Vercel lets the public site stay a cheap, cached, read-only Worker, and gives the Studio room for database writes and full renders.

## 2. One codebase, two websites

There is only one Next.js app in this repo. It is **built twice**, and each build behaves differently based on where it runs:

```mermaid
flowchart TB
    R["This repository"] --> B1["pnpm deploy<br/>(OpenNext build)"]
    R --> B2["Vercel build<br/>(git push to main)"]
    B1 --> W["Cloudflare Worker<br/>serves / and /room"]
    B2 --> S["Vercel<br/>serves the Studio"]

    W -- "/studio, /login, /api/auth<br/>are redirected to" --> S
    S -- "studio.nmadhukumar.com/work<br/>is rewritten internally to" --> SR["/studio/work"]
```

- **On the Worker**, `next.config.mjs` adds redirects so `/studio/*`, `/login` and `/api/auth/*` go to `STUDIO_URL`. The Worker never signs anyone in.
- **On Vercel** (`process.env.VERCEL` is set), `src/middleware.ts` rewrites bare paths such as `/work` to `/studio/work`, so the Studio lives at the root of its own domain. It also checks the sign-in and adds a strict Content Security Policy to every Studio page.
- `NEXT_PUBLIC_STUDIO_BASE` (set in `next.config.mjs`) is `""` on Vercel and `"/studio"` locally, so Studio links work in both places.

Locally, `pnpm dev` runs both halves on one server: the site at `http://localhost:3000` and the Studio at `http://localhost:3000/studio`.

## 3. How content is stored

All site content lives in the `Section` table. Each part of the page is one **section**, identified by a `key`. Each section has **two rows**: the `DRAFT` the owner is editing, and the `PUBLISHED` copy visitors see. The `data` column is JSON, and its shape is enforced by a Zod schema in `src/schemas/`.

```mermaid
erDiagram
    User ||--o{ Session : "signs in as"
    User {
        string email
        string password "PBKDF2 hash"
        enum role "OWNER"
    }
    Session {
        string sessionToken
        datetime expires
    }
    Section {
        string key "hero, about, work..."
        enum status "DRAFT or PUBLISHED"
        json data "checked by src/schemas"
        datetime updatedAt "version for safe saves"
    }
    Media {
        string url
        string key "R2 object key"
        enum kind "IMAGE, VIDEO, DOCUMENT"
        int width
        int height
    }
    Activity {
        string kind "save, publish, revert"
        string section
        string message
    }
    LoginAttempt {
        string key "email, IP or trusted address"
        int failures
        datetime lockedUntil
    }
```

| Table          | Holds                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------- |
| `Section`      | All content. One row per section per status (unique on `key` + `status`).                          |
| `Media`        | A record of every uploaded file in R2, with its size and type.                                     |
| `User`         | The single Studio owner.                                                                           |
| `Session`      | One row per signed-in device. Deleting it signs that device out.                                   |
| `LoginAttempt` | Failed sign-ins per email and per IP, for the lockout, and addresses the owner has signed in from. |
| `Activity`     | The log of saves, publishes and reverts shown in the Studio.                                       |

The sections, in page order, are listed in `src/lib/sections.ts`:

| Key          | What it is on the site                                     | Component (`src/components/public/`)     |
| ------------ | ---------------------------------------------------------- | ---------------------------------------- |
| `hero`       | Opening screen with the showreel                           | `Hero.tsx`                               |
| `about`      | Bio and portrait                                           | `AboutBlock.tsx`                         |
| `impact`     | The numbers strip                                          | `ImpactStrip.tsx`                        |
| `clients`    | Scrolling client logos                                     | `ClientsMarquee.tsx`                     |
| `work`       | Project cards and videos                                   | `WorkConsole.tsx`                        |
| `praise`     | Testimonials                                               | `Testimonials.tsx`                       |
| `experience` | Career timeline                                            | `Experience.tsx`                         |
| `resume`     | The downloadable résumé (PDF linked from the menu)         | `Nav.tsx`                                |
| `room`       | The Drawing Room (`/room`) and its teaser on the home page | `MoodBoard.tsx`, `DrawingRoomTeaser.tsx` |
| `contact`    | Email, social links, availability status                   | `ContactBlock.tsx`                       |
| `settings`   | Site title, SEO, share image, navigation, footer, domain   | used across the layout                   |

The default content for every section is in `prisma/seed.ts`. It fills a fresh database, and the site falls back to it when a section has no row yet, or in local development when no database is set. The menu, footer and brand defaults are in `src/schemas/settings-defaults.ts`.

## 4. From an edit to the live site

Nothing the owner types reaches visitors until they press **Publish**.

```mermaid
sequenceDiagram
    actor Owner
    participant Studio as Studio (Vercel)
    participant DB as PostgreSQL
    participant Worker as Public site (Worker)
    actor Visitor

    Owner->>Studio: Edit a field on the live preview
    Owner->>Studio: Save
    Studio->>Studio: Check against the section's Zod schema
    Studio->>DB: Write the DRAFT row (only if nobody saved since)
    Note over DB: Visitors still see the PUBLISHED row

    Owner->>Studio: Publish
    Studio->>DB: Copy every DRAFT to PUBLISHED, in one transaction
    Studio->>Worker: POST /api/revalidate (with REVALIDATE_SECRET)
    Worker->>Worker: Drop the cached pages
    Studio->>Worker: Load / and /room once to rebuild the cache
    Visitor->>Worker: Open nmadhukumar.com
    Worker-->>Visitor: New content, served from the cache
```

What each step does in the code:

| Step    | File                                                                 | Detail                                                                                                                                                                                    |
| ------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edit    | `src/components/studio/SectionEditor.tsx`                            | The right-hand panel. Fields and their limits come from the same Zod schemas the server uses (`src/lib/section-schemas.ts`). Unsaved changes are tracked in `src/stores/studio-store.ts`. |
| Preview | `src/components/studio/StudioLandingPreview.tsx`, `PreviewFrame.tsx` | The preview uses the real public components, so what the owner sees is what visitors get.                                                                                                 |
| Save    | `src/actions/save-draft.ts`                                          | Validates, then updates the draft only if its `updatedAt` still matches what the editor loaded. If another tab saved first, the save is refused instead of overwriting it.                |
| Publish | `src/actions/publish.ts` → `publishAll()`                            | Copies every draft to published in one transaction, so the site never goes live half-updated. Writes an `Activity` row.                                                                   |
| Refresh | `src/lib/revalidate.ts` → `refreshLiveSite()`                        | Tells the Worker to clear its cache, then warms `/` and `/room` so no visitor waits for the rebuild. If this fails, the Studio shows **Refresh live site** to retry.                      |
| Revert  | `src/actions/publish.ts` → `revertDraftsToPublished()`               | Throws away all drafts and copies the published content back.                                                                                                                             |

## 5. How uploads work

Files never pass through Vercel (it refuses request bodies over 4.5 MB). The Studio hands the browser a short-lived signed address, and the browser sends the file **directly to R2**.

```mermaid
sequenceDiagram
    actor Owner
    participant Browser
    participant Studio as Studio (Vercel)
    participant R2 as R2 bucket "images"
    participant DB as PostgreSQL

    Owner->>Browser: Drop a file on an image or video field
    Browser->>Studio: createUpload(type, size)
    Studio-->>Browser: Signed PUT URL + new random key
    Browser->>R2: PUT the file (progress bar shown)
    Browser->>Studio: finishUpload(key)
    Studio->>R2: Read the start of the file, check its real type
    Studio->>DB: Record it in Media
    Studio-->>Browser: https://media.nmadhukumar.com/<key>
    Note over Browser: The URL is saved into the section on the next Save
```

- **Code:** `src/actions/media.ts` (server side), `src/lib/media-upload-client.ts` (browser side), `src/lib/file-signature.ts` (checks the file really is the image or video it claims to be).
- **Allowed hosts:** `src/lib/media-hosts.json` lists the outside domains images and videos may come from, besides our own media domain (`NEXT_PUBLIC_MEDIA_URL`). The schemas and the Content Security Policy both read it.
- **Deleting:** a file still used by a draft or the live site cannot be deleted. **Settings → unused uploads** finds and removes files nothing uses, leaving alone anything added in the last day (`getUnusedMedia`, `purgeUnusedMedia`).

## 6. How the public site stays fast

The Worker has a very small CPU budget per request, so the public site is built to do almost no work per visit.

```mermaid
flowchart LR
    V(["Visitor request"]) --> Q{"Page in cache?"}
    Q -- "yes (almost always)" --> HIT["Served from the edge cache<br/>no database, no render"]
    Q -- "no (first visit after publish)" --> RD["Read all PUBLISHED sections<br/>in ONE database query"]
    RD --> RN["Render the page"]
    RN --> ST["Store it in R2 cache,<br/>tagged content:&lt;section&gt;"]
    ST --> HIT2["Serve it"]
    P["Publish"] -. "clears the tags" .-> Q
```

- `src/lib/content.ts` reads every section in a single `findMany`, cached with `unstable_cache` and tagged per section (`content:hero`, `content:work`, ...). One query instead of eleven is what keeps the first render under the CPU limit.
- `open-next.config.ts` stores the cache in R2 (`madhuportfolio-cache`) with a regional copy in front, and uses D1 (`madhuportfolio-tag-cache`) to track which tags were cleared.
- `src/lib/db.ts` connects through **Hyperdrive** on the Worker and through `DATABASE_URL` everywhere else.
- `src/app/api/revalidate/route.ts` is the only way the cache is cleared. It requires `REVALIDATE_SECRET`.
- Uploaded videos are resized by Cloudflare (`/cdn-cgi/media/`), which also makes the opening-frame still for a video with no thumbnail (`src/lib/media-src.ts`).
- LinkedIn and Instagram thumbnails are fetched by `/api/linkedin-thumb` and `/api/instagram-thumb`, which share `src/lib/thumb-proxy.ts`. If a thumbnail cannot be fetched, the card falls back to its cover.

## 7. Sign-in and security

- **One owner account.** Auth.js v5 with an email and password (`src/auth.ts`, `src/auth.config.ts`). Passwords are stored as salted PBKDF2-SHA256 hashes (`src/lib/password.ts`); older bcrypt hashes still work. Create or reset it with `pnpm admin:create`.
- **Sessions** last a week and are stored in the database, so changing the password signs out every device (`src/lib/studio-sessions.ts`).
- **Lockout:** five wrong passwords lock the email or IP, starting at 1 minute and doubling up to 1 hour. An address the owner has signed in from before is not held back by the email lock, so other people's failed tries cannot lock the owner out there (`src/lib/login-throttle.ts`).
- **Studio pages** get a fresh nonce-based Content Security Policy on each load (`src/lib/studio-csp.ts`, applied in `src/middleware.ts`).
- **Everything the Studio saves** is validated by Zod on the server, whatever the browser sends.
- **Secrets** live only in Vercel and Cloudflare. `.env` is git-ignored; `.env.example` lists every variable with empty values.

## 8. Folder by folder

```text
.
├── docs/                  Handover and deployment guides
├── prisma/
│   ├── schema.prisma      Database tables (see section 3)
│   ├── migrations/        Every change to the tables, applied in order
│   └── seed.ts            Default content for every section
├── public/                Static files served as-is: favicon, iPhone icon, Google verification,
│                          and _headers (Cloudflare cache rule for built files)
├── scripts/
│   ├── create-admin.ts    pnpm admin:create: make or reset the Studio owner
│   ├── rewrite-media-urls.ts  pnpm media:rewrite-urls: point stored files at a new media domain
│   └── clean-next-build.mjs   Clears stale build output before each build
├── patches/               A fix to the pg-cloudflare package, applied by pnpm on install
└── src/
    ├── app/               Routes (each folder is a URL)
    │   ├── (public)/      The visitor site: / (page.tsx) and /room
    │   ├── studio/        The editor: /studio and /studio/<section>
    │   ├── login/         Studio sign-in page
    │   └── api/           auth, revalidate, health, ping, and LinkedIn/Instagram thumbnail proxies
    ├── actions/           Server actions the Studio calls: save, publish, upload, account
    ├── components/
    │   ├── public/        Everything visitors see (Hero, WorkConsole, MoodBoard, ...)
    │   ├── studio/        The editor UI (shell, rail, top bar, editing panel, uploads)
    │   └── auth/          The sign-in form
    ├── schemas/           One Zod schema per section: the shape and limits of its content
    ├── lib/               Shared logic: content reads, database, caching, media, helpers
    ├── stores/            Studio client state (unsaved changes, upload lock)
    ├── styles/            tokens.css (colours, type), base.css, mobile.css, Studio styles
    ├── fonts/             The headline font (Newsreader) and its licence, loaded in app/layout.tsx
    ├── generated/         Prisma client, generated on install (git-ignored)
    ├── auth.ts            Sign-in setup
    └── middleware.ts      Studio routing, sign-in check, security headers
```

**Config files at the root** (they must stay at the root, the tools look for them there):

| File                             | Used by                                                                |
| -------------------------------- | ---------------------------------------------------------------------- |
| `package.json`, `pnpm-lock.yaml` | Dependencies and the `pnpm` commands                                   |
| `pnpm-workspace.yaml`, `.npmrc`  | pnpm settings: allowed install scripts, the patch, a security override |
| `next.config.mjs`                | Next.js: redirects, security headers, image rules, build-time checks   |
| `open-next.config.ts`            | How the app is packaged for Cloudflare Workers, and its cache          |
| `wrangler.jsonc`                 | The Worker's Cloudflare resources: Hyperdrive, R2, D1, rate limit      |
| `prisma.config.ts`               | Prisma: where the schema is and which database to use                  |
| `tsconfig.json`                  | TypeScript settings                                                    |
| `eslint.config.mjs`              | Lint rules                                                             |
| `.prettierrc`, `.prettierignore` | Code formatting                                                        |
| `.gitattributes`                 | Keeps line endings the same on Windows, macOS and Linux                |
| `docker-compose.dev.yml`         | An optional local PostgreSQL for development                           |
| `.env.example`                   | Every environment variable, with empty values                          |

**Not in the repo.** `.gitignore` keeps local files the site's source does not need out of git:

| Ignored                                                  | Why                                           |
| -------------------------------------------------------- | --------------------------------------------- |
| `.env`, `.env.*`, `.dev.vars`, keys and credential files | Secrets. Only `.env.example` is committed     |
| `node_modules/`, `.pnpm-store/`                          | Installed by `pnpm install`                   |
| `.next/`, `.open-next/`, `.wrangler/`, `*.tsbuildinfo`   | Build output and local caches                 |
| `src/generated/`, `next-env.d.ts`, `cloudflare-env.d.ts` | Generated types and Prisma client             |
| `.claude/`, `.vscode/`, `scratchpad/`, `SEO-PLAYBOOK.md` | Editor settings, tool files and private notes |

## 9. Where to change what

| I want to                                 | Change                                                                                                                                                                                                                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Change text, images or links on the site  | Nothing in code. Use the Studio.                                                                                                                                                                                                                                                                 |
| Change how a section looks                | Its component in `src/components/public/` and the styles in `src/styles/base.css` / `mobile.css`                                                                                                                                                                                                 |
| Change colours everywhere                 | `src/styles/tokens.css`                                                                                                                                                                                                                                                                          |
| Change fonts                              | Loaded in `src/app/layout.tsx` (headline files in `src/fonts/`), assigned in `src/styles/tokens.css`                                                                                                                                                                                             |
| Add a field to a section                  | 1. Add it to the schema in `src/schemas/<section>.ts` (with a default). 2. Show it in the component. 3. Add its default to `prisma/seed.ts`. 4. The Studio's panel builds its fields from the section's data, so the field appears there; give it a readable name in `src/lib/studio-labels.ts`. |
| Add a whole new section                   | Add the key to `src/lib/sections.ts`, a schema in `src/schemas/`, register it in `src/lib/section-schemas.ts`, add a reader in `src/lib/content.ts`, defaults in `prisma/seed.ts`, then render it in `src/app/(public)/page.tsx`                                                                 |
| Change a database table                   | Edit `prisma/schema.prisma`, then `pnpm prisma:migrate` to create a migration                                                                                                                                                                                                                    |
| Allow images from a new domain            | `src/lib/media-hosts.json`                                                                                                                                                                                                                                                                       |
| Change Studio routing or security headers | `src/middleware.ts` and `next.config.mjs` (keep both halves in step, see section 2). A new file in `public/` that Studio pages use must also be added to `STUDIO_PASSTHROUGH` in the middleware                                                                                                  |

## 10. Run it locally

```bash
pnpm install
cp .env.example .env     # set DATABASE_URL at minimum; the Prisma CLI reads .env, not .env.local
pnpm prisma migrate deploy
pnpm db:seed             # first run only: overwrites every section, draft and published
pnpm admin:create        # creates the Studio owner from ADMIN_EMAIL / ADMIN_PASSWORD
pnpm dev                 # http://localhost:3000, Studio at /studio
```

No Postgres to hand? `docker-compose.dev.yml` starts one on `127.0.0.1:5432`. It reads `POSTGRES_DB`, `POSTGRES_USER` and `POSTGRES_PASSWORD` from your environment or an env file:

```bash
docker compose -f docker-compose.dev.yml up -d
```

Uploads need the `R2_*` variables. Leave them empty and the Studio runs with uploads turned off.

## 11. Checks

| Command                                      | What it does                                               |
| -------------------------------------------- | ---------------------------------------------------------- |
| `pnpm check`                                 | The "done" gate: lint, typecheck, `prisma validate`, build |
| `pnpm lint`, `pnpm typecheck`, `pnpm format` | Individual checks (`pnpm format:write` fixes formatting)   |

`pnpm check` runs `next build`, which reads the published content from `DATABASE_URL`.

## 12. Deploying

The same repo builds twice: the public site to a Cloudflare Worker, the Studio to Vercel. The Worker build does **not** work on native Windows; use WSL, macOS, Linux or CI. Steps and the full environment-variable list are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

| What                 | How                                                               |
| -------------------- | ----------------------------------------------------------------- |
| Studio (Vercel)      | Push to `main`; Vercel builds and deploys it                      |
| Public site (Worker) | `pnpm deploy` with `STUDIO_URL` set, or Cloudflare Workers Builds |
| Database changes     | `pnpm prisma migrate deploy` against the production database      |

Never commit `.env` or any secret. `.env.example` lists every variable with empty values.

## 13. Rules that keep it working

1. **Nothing under `src/app/(public)` may write to the database or do heavy work.** It runs in the Worker and would hit the CPU limit (error 1102). Read content only through `src/lib/content.ts`.
2. **Every change to content shape goes through a schema** in `src/schemas/`. The server rejects anything the schema does not allow.
3. **Routing changes touch both halves**: `next.config.mjs` (Worker redirects) and `src/middleware.ts` (Studio rewrites).
4. **`REVALIDATE_SECRET` must match** on Vercel and Cloudflare, or publishing will not refresh the live site.
5. **Run `pnpm check`** before every deploy.

## 14. Further reading

| You want to                                                      | Read                                       |
| ---------------------------------------------------------------- | ------------------------------------------ |
| Take over the site (accounts, secrets, runbook, checklist)       | [`docs/HANDOVER.md`](docs/HANDOVER.md)     |
| Deploy or change hosting (env vars, Cloudflare and Vercel setup) | [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) |
