# GovCareer Project Status

## Architecture Decision
- Primary backend database provisioned as **Firebase Firestore** (with Google Authentication and hardened `firestore.rules`) because Cloud SQL Developer Edition quota was exhausted on the current project (max 2 apps per project).
- Server-side Express API (`server.ts`) handles Vite dev middleware, redirect-safe public URL checks (`/api/sources/check`, `/api/sources/inspect-feed`, `/api/upstream/status`), IST lifecycle evaluation (`/api/lifecycle/evaluate`), and server-side Gemini AI (`gemini-helium` via `ai.interactions.create`).
- Note: This starter workspace contained no legacy source files from `https://govcareer.onrender.com`; an optional `GOVCAREER_UPSTREAM_API_URL` bridge probe is configured so an existing Render deployment can be linked without overwriting its database.

## Implemented & Wired Modules
- Premium lavender atmospheric visual system (`#B69AFF`, `#D9C8FF`, `#7050D8`, `#8565F5`, `#F3EEFF`, `#FAF9FD`, `#211B35`, `#77718B`) with Plus Jakarta Sans + DM Sans + JetBrains Mono.
- Hardened Firestore schema (`firebase-blueprint.json`), ESLint-verified `firestore.rules` (including lifecycle, extension, amendment history, and archive fields), and deployed rules.
- Public homepage with real active IST Firestore metrics (zero fabricated vacancies or sample alerts), archived notice count, multi-field search, 12 sectors, and live sector chart.
- Explore, Central, State, Defence, Railways, Banking, and PSU views with **Active Listings | Historical Archive** separation, multi-criteria filtering, sorting by `effectiveDeadline`, and 3-way comparison modal.
- Detailed Recruitment view with structured specs, original vs extended effective deadline, verification timestamps, source status, amendment history, official links, bookmarking, tracker link, and deterministic eligibility card.
- Standalone Deterministic Eligibility Engine + exact age-on-cutoff calculator.
- Exam Calendar, Admit Cards, Answer Keys, and Results Centre.
- Official Source Registry (30 real Indian recruitment authorities).
- Split-screen Google Auth page and Candidate Workspace (Dashboard, Saved Jobs, Application Tracker, Profile Editor).
- Exam Preparation Studio (AI Study Coach, AI Practice Quiz Generator, Syllabus Map).
- Career Tools (7th CPC Pay Matrix Explorer, Authenticity Checker, Document Checklist).
- Admin Console (Overview + IST Expiry Sweep + Optional Upstream Bridge Status, Recruitments CRUD + Deadline Extension modal, AI Extraction Review, Exam/Result Publisher, Source Registry Sync + URL Health Checker + Official Link Scanner, Users, Immutable Audit Logs).
- Full PWA configuration (manifest, SVG + PNG + maskable icons, service worker, install button, offline indicator).
- Regression test suite (`tests/lifecycle.test.ts`) verifying IST active, closing-soon, closes-today, expired/archived, extended-deadline override, cancelled override, and batch transition summary.

## Security & Access
- Bootstrapped super admin email configured in Firestore security rules (`dheerajchukka886@gmail.com` with `email_verified == true`).
- Candidate PII and subcollections strictly isolated per authenticated UID.
- Unverified `pending_review` recruitment records blocked from non-admin reads at the rule layer.
- Outbound portal inspection routes restrict HTTP/HTTPS schemes, block loopback/private/IPv6/metadata hosts, validate every redirect hop manually, and cap response reads to 512 KB.

## Remaining Production Milestones (External Infrastructure)
- Persistent background cron/queue workers (Cloud Scheduler or Render Cron) to invoke `/api/lifecycle/evaluate` and permitted-source checks automatically when no browser is open.
- Native Kotlin/Jetpack Compose Android application and signed release pipeline.
- Email/password authentication provider enablement (requires manual activation in Firebase Console if desired alongside Google Sign-In).
- Email / Web Push VAPID delivery worker.
