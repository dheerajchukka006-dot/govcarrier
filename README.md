# GovCareer

**Every Opportunity. Every Career. One Platform.**

GovCareer is an India-wide government recruitment intelligence platform built with React, TypeScript, Vite, Tailwind CSS, Express, Firebase (Firestore + Google Auth), server-side Gemini AI, and Progressive Web App (PWA) support.

## Core Modules

- **Discovery & Search**: Homepage intelligence snapshot, 12 sector categories (Central, State, Defence, Army & Agniveer, Railways, Banking, PSUs, Research, Healthcare, Education, Engineering, Police), advanced filters, sorting, and side-by-side comparison.
- **Deterministic Eligibility Engine**: Rule-based qualification, stream, marks, age-on-cutoff-date, standard GoI category relaxation, and experience evaluation.
- **Examinations & Releases**: Unified exam calendar, admit cards, answer keys, and results portal linking strictly to verified official portals.
- **Official Source Registry**: Transparent directory of 30 canonical Indian recruitment authorities with honest monitoring status and SSRF-safe connectivity checks.
- **Candidate Workspace**: Google Sign-In, saved opportunities, candidate-confirmed application tracker, practice quiz attempt log, and private profile editor.
- **Exam Preparation Studio**: Server-side Gemini study coach, structured AI practice quiz generator (clearly labeled non-official), and core syllabus map.
- **Career Tools**: Official 7th CPC Pay Matrix Explorer (Levels 1–14), heuristic recruitment authenticity checker, and application document checklist.
- **IST Lifecycle, Expiry & Amendment Engine**: Shared `Asia/Kolkata` (IST) evaluation (`src/lib/lifecycle.ts`) separates **Active Listings** from the **Historical Archive** (expired notices are never deleted), honours extended `effectiveDeadline` over `originalDeadline`, and logs expiry sweeps and corrigenda in immutable audit logs.
- **Admin Console**: Role-restricted control centre with recruitment CRUD, **Run IST Expiry Sweep**, **Extend Deadline / Amendment** modal, **Scan Links** official portal feed inspection, AI official notice extraction review, exam/result publishing, directory sync, live source URL checks, optional upstream API status probe, user list, and immutable audit logs.
- **Installable PWA**: Web App Manifest, PNG icons (`192x192`, `512x512`, maskable `512x512`, `apple-touch-icon.png`), Workbox service worker, in-app install prompt, and offline indicator.

## Development & Regression Tests

```bash
npm install
npx tsx tests/lifecycle.test.ts
npm run dev
```

## Build & Lint

```bash
npm run lint
npm run build
```

## Environment Variables

See `.env.example`:
- `GEMINI_API_KEY`: Configure via **Settings > Secrets** to enable server-side Gemini AI study coaching, quiz generation, and admin notice extraction.
- `GOVCAREER_UPSTREAM_API_URL` (optional): Public base URL for connecting to an external GovCareer production backend (for example, `https://govcareer.onrender.com`). Check status via `GET /api/upstream/status`.
