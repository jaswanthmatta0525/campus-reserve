# Campus Reserve

A Campus Facility Booking Platform built for the **Lambda Hackathon** (*Theme: Beyond the Group Chat — Focus Area 5: Booking Shared Resources*).

## The Problem & Why Existing Workflows Fail

Campus spaces—auditoriums, sports courts, study rooms, and counseling slots—are typically coordinated through WhatsApp groups, Google Forms, paper registers, and email chains. These break down in practice:

- **Double bookings & race conditions:** Two clubs submit a Google Form for the same auditorium slot before an admin manually checks a spreadsheet.
- **Fake or duplicate bookings:** Students book sports courts with made-up teammate names or block multiple slots without showing up.
- **No privacy for sensitive requests:** Counseling appointments routed through shared forms or general admin inboxes expose private student information.
- **Manual desk verification:** Staff have no reliable way to verify confirmed reservations at the venue.

**Campus Reserve** replaces these ad-hoc flows with a single role-isolated web app backed by atomic Firestore slot locks, roster-verified participant IDs, strict database-level counseling privacy, and Crockford Base32 check-in passes.

## Core Features & Edge Cases Handled

- **Role-Isolated Access:** Separate login flows for Students/Clubs and Staff/Counselors backed by Firebase Authentication and Firestore security rules.
- **Main Auditorium Reservations (Concurrency & Lazy Expiry):** Custom 1–8 hour bookings with dynamic fee calculation, overlap blocking, 5-minute atomic transactional slot holds (`slotLocks`), automatic lazy expiry of abandoned holds, and a sandbox payment modal (UPI, Card, NetBanking) issuing Crockford Base32 digital passes (`AUD-XXXX`).
- **Library & Sports Courts (Anti-Abuse):** Live slot availability with per-participant 10-character Student ID roster verification (`students` collection), blocking unregistered, inactive, or duplicate IDs.
- **Private Counseling Requests (Strict Privacy):** Strictly isolated from general staff accounts and public `slotLocks` at the Firestore rules layer; only `COUNSELOR` accounts can approve/reject requests and issue confidential `CNS-XXXX` reference codes.
- **Desk Check-In & Management:** Role-scoped reference code check-in, My Bookings ledger with 5-second undo-toast cancellation that frees locks, and Staff press-and-hold demo booking reset.

## Honest Limits & Trade-Offs

- **Sandbox Payment:** The Auditorium payment step is a simulated gateway (no real money integration) built to demonstrate the hold-to-confirm state machine.
- **Sample Roster:** Uses a seeded fictional roster (no real student personal data) instead of live university SSO/ERP integration.
- **Client-Triggered Lazy Expiry:** Expired holds are released on read/write transactions rather than via paid background cron jobs (Cloud Functions), keeping the MVP zero-cost while remaining race-condition safe.

## Demo Login Credentials (Fictional Sample Data)

No real student personal data is used. Use these seeded demo accounts to test all three roles:

| Role | Full Name | ID | Password |
| --- | --- | --- | --- |
| **Student / Club** | `Aarav Sharma` | `26CR010101` | *(Not required)* |
| **Student (Teammate IDs)** | `Diya Reddy`, `Rohan Verma`, `Ananya Nair` | `26CR010102` – `26CR010110` | *(Used for group bookings)* |
| **Facility Staff** | `Rajesh Kumar` | `STF2601001` | `staff@2601` |
| **Counselor** | `Dr. Sunita Desai` | `CNS2601001` | `counsel@2601` |

## Firestore Collections

| Collection | Purpose |
| --- | --- |
| `users/{uid}` | Authenticated user profiles (`name`, `email`, `role`, `studentId`) |
| `students/{studentId}` | Authorized student roster used for login and group booking checks |
| `facilities/{facilityId}` | Campus facility definitions, hourly fees, hold timers, and minimum IDs |
| `bookings/{bookingId}` | Reservations, statuses, reference codes, and participant IDs |
| `slotLocks/{lockId}` | Atomic transactional locks preventing double-booking and overlapping holds |

Deploy the included `firestore.rules` to your Firebase project via the Firebase Console or Firebase CLI (`firebase deploy --only firestore:rules`).

## Tech Stack & Open-Source Credits

Built using the following open-source libraries, frameworks, and cloud services:

- **[React](https://react.dev/) (v19)** & **[TypeScript](https://www.typescriptlang.org/)** — UI and type safety
- **[Vite](https://vite.dev/)** — Build tool and dev server
- **[Tailwind CSS](https://tailwindcss.com/) (v4)** — Styling and micro-interactions
- **[Lucide React](https://lucide.dev/)** — Open-source icon set
- **[Firebase](https://firebase.google.com/) (Auth & Cloud Firestore)** — Authentication, database, transactional locks, and security rules
- **[tsx](https://github.com/privatenumber/tsx)** — TypeScript test runner (`node:test`)

## AI Coding Tools Disclosure

In accordance with the Lambda Hackathon rules, **Google Gemini** and **Google AI Studio** were used as AI coding assistants during development for React UI component scaffolding, Tailwind CSS styling/micro-interactions, and boilerplate refinement. All system architecture, Firestore collection modeling, concurrency/edge-case design, security rule verification, and end-to-end testing were directed, reviewed, and verified by the team.

## Local Development

```bash
npm install
npm run dev
```

The development server runs at `http://localhost:3000`.

### Scripts

- `npm run dev` — Start the Vite development server
- `npm run build` — Build the production bundle into `dist/`
- `npm run preview` — Preview the production build locally
- `npm run lint` — Type-check with TypeScript (`tsc --noEmit`)

### Unit Tests

```bash
npx tsx --test src/utils/bookingLogic.test.ts
```

## Deploying to Vercel

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the project in [Vercel](https://vercel.com/new).
3. Verify the build settings (auto-detected by Vercel):
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Click **Deploy**.
5. Add your Vercel deployment domain to **Firebase Console → Authentication → Settings → Authorized domains** so Firebase sign-in works in production.
6. Ensure your Firebase credentials are configured in `src/firebase/config.js` and `firestore.rules` is published in your Firebase project.
