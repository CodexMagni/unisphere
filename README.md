# UniSphere
## Complete University Management & Student Success System

> One Platform. Every Step of the University Journey.

---

## Overview

UniSphere is a full-featured university management ecosystem built with React. It covers the complete student lifecycle — from programme discovery and application through registration, academic study, at-risk monitoring, and communication.

The system includes a **Student Early Warning Engine** that identifies learners who may be falling behind, and enables lecturers and student success officers to intervene with documented, trackable support.

---

## Getting Started

### Prerequisites
- Node.js 20+
- npm 9+
- A Neon (PostgreSQL) database

### Installation & Database Setup

1. **Install dependencies**: `npm install`
2. **Configure the environment**: copy `.env.example` to `.env` and fill in at least `DATABASE_URL`, `JWT_SECRET` and `APP_URL`. Every variable is documented in `.env.example`. Never commit `.env`.
3. **Create the schema**: the server applies safe, additive migrations automatically on start-up (it never drops tables or deletes records).
4. **(Optional) Load demo data** for local development: `npm run db:seed`. Demo records are flagged `is_demo` and are kept separate from real records.
5. **Create a real administrator** (works without demo data):
   ```bash
   npm run create-admin -- "Full Name" admin@yourschool.ac.za
   ```
   This prints a one-time activation link (valid 72 hours) where the admin sets their own password.
6. **Start the server and client**: `npm run dev:all`
   * API: `http://localhost:5000` (WebSockets authenticated with the login token)
   * Web app: `http://localhost:5173` (Vite proxies `/api` and `/socket.io` to port 5000)
7. **Run the tests**: `npm test` (uses an in-memory PostgreSQL and an in-memory mail driver, so it never touches real data or sends email).

---

## Demo Accounts

Seeded demo accounts can sign in **only** when `ENABLE_DEMO_ACCOUNTS=true` **and** `NODE_ENV` is not `production`. When enabled, the login page shows one-click demo sign-in buttons provided by the server; no demo passwords exist in the frontend code. In production, demo accounts can't sign in, so create real staff accounts with `npm run create-admin` and the **Invite staff member** button (Admin → Academic Staff).

---

## Learner Journey (Admissions → Registration)

1. **Discover**: the public landing page and `/register` list programmes with fees, entry requirements, intake dates, application deadlines and admissions contact details.
2. **Apply**: the applicant creates an account (role `applicant`) and a **Draft** application, then receives an email-verification link.
3. **Upload documents** in the applicant portal (`/applicant`): ID/passport, academic record, optional proof of address, and later the registration/payment proof. Accepted types are PDF, JPG, PNG and WEBP up to `MAX_UPLOAD_MB`. The file's real type is checked from its contents, not its extension. Uploads show progress, and success is shown only after the server has stored the file.
4. **Submit**: the status moves Draft → **Submitted**, and a receipt email is sent exactly once.
5. **Admissions review** (Admin → Applications): preview or download each document, mark it **Verified** or **Needs replacement** (with a note; the applicant is notified), add internal notes (never shown to applicants) or messages to the applicant (emailed), **request more information**, **approve**, or **reject with a reason**. Every action is recorded in the audit log with who did it and when.
6. **Approval** does **not** create a student. The applicant is asked to upload registration/payment proof.
7. **Registration**: once the payment proof is verified, staff press **Complete registration**. This happens exactly once, even with retries or double-clicks. It upgrades the applicant's own account to `student`, assigns a student number, creates module enrolments, and emails a confirmation with next steps. **No password is ever emailed**: students keep the password they chose, and can use *Forgot password* if needed.

Application statuses: Draft · Submitted · Under review · More information required · Approved · Registered · Rejected.

## Teaching & Learning

- **Admin → Curriculum**: create and edit programmes (fees, intake dates, deadlines, open/closed), terms and modules, and assign lecturers to modules.
- **Lecturer → Course Content**: publish materials (files or links) and assignments for **their own modules only**, with clear Draft/Published states. They can view and download submissions. Attendance registers are saved per session (re-saving a date updates it rather than double-counting).
- **Student → Coursework**: download published materials, see deadlines, submit work (PDF/DOCX), and read results and feedback.

## Access Control

Every rule is enforced on the server, not just by hiding buttons:

| Role | Can see / do |
|---|---|
| Applicant | Only their own application, files, messages and notifications |
| Student | Only their own grades, attendance, submissions, messages and risk status; materials/assignments of enrolled modules; directory limited to their lecturers and support staff |
| Lecturer | Only modules assigned to them and the students enrolled in them; can grade, take attendance, post materials, announcements and assignments only there |
| Student support | Students' academic and contact information (not ID numbers or addresses), risk cases and interventions |
| Admin | Applications, documents, curriculum, users, email console, reports, audit log, retention |

Sockets require a valid login token, and events are sent only to the users allowed to see them.

## Data Persistence

PostgreSQL (Neon) is the single source of truth. The browser keeps only the sign-in token and temporary interface state (open menus, form drafts), never school data.

- **Every change goes through an authenticated API and is saved before the screen updates.** This covers applications, documents, decisions, enrolments, grades, attendance registers, messages and their read status, announcements, materials, assignments, submissions, notifications, programmes, modules, terms, staff invitations and profile settings. If saving fails, the user sees the server's error and their input stays in the form so they can retry.
- **On page load and after sign-in**, all data is fetched from the API. Nothing falls back to demo data if the API or database is unavailable; an error is shown instead.
- **Duplicate protection.** Every write carries an `Idempotency-Key`; a retried request returns the original result instead of saving twice. Unique indexes on enrolments, grades, attendance and risk cases add a second line of defence.
- **Integrity.** Multi-step writes run in transactions (applicant sign-up, registration, attendance registers, enrolment changes, file bytes + metadata). Foreign keys and check constraints are added `NOT VALID`: enforced for new and changed rows without rewriting existing data.
- **Files** (profile photos, application documents, payment proof, course materials, submissions) are stored as `BYTEA` in `file_blobs`, with metadata in `files` linking each to its owner, application, module or assessment.

## Files, Privacy & Retention

- Files are **private**. Bytes are stored in PostgreSQL (`file_blobs`, BYTEA) by default, or in a private folder with `FILE_STORAGE=local`, under random generated names. Metadata (owner, application, document type, review status, reviewer, timestamps) is stored in `files`. There is no public URL: every download goes through `/api/files/:id/content` with an authorisation check, and staff access to applicant documents is audited.
- The old public `uploads/` folder is no longer served. Its files were imported into private storage on first start-up.
- **Retention**: document files of applications rejected more than `RETENTION_REJECTED_DAYS` ago are deleted automatically (daily). Each deletion is audited and the metadata is kept. Admins and applicants can also delete individual documents; applicants can't delete verified ones.
- Passwords are hashed with bcrypt. Email-verification, reset and activation tokens are single-use and expire, and only their hash is stored. Emails that contain those links are never stored, so they can't be re-sent from the console.
- **Recommended operations**: enable Neon point-in-time restore and scheduled backups, and test a restore regularly. Write down who may view registration documents and for how long, and set `RETENTION_REJECTED_DAYS` to match.

## Email (Brevo)

- Transactional emails (verification, application receipt, document requests, status changes, registration confirmation, password reset) are sent through the **Brevo API** from the server. `BREVO_API_KEY` never reaches the browser.
- Every email is first recorded in the outbox (`email_queue`) with an **idempotency key**, so retried actions don't send duplicates. The result (accepted or failed, with the provider's error) is stored. **Admin → Email System** shows failures and lets admins retry failed, non-sensitive messages.
- Configure the sender with `MAIL_FROM_NAME` and `MAIL_FROM_EMAIL`, and the reply address separately with `MAIL_REPLY_TO`. Use a sender address on a domain the school owns, verify it in Brevo, and add Brevo's SPF and DKIM DNS records. A personal address (for example a Gmail account) should be used only as a reply-to, or as a sender if Brevo has verified it. Never present it as an official school address.
- **Newsletter (marketing)** is separate: only users who tick the opt-in box are added to `BREVO_NEWSLETTER_LIST_ID`. Opting out in *My Profile* removes them from the list, and Brevo campaigns include Brevo's own unsubscribe link.

---

## Key Features

### For Administrators
- **Dashboard** — Enrolment trends, module pass rates, application pipeline, at-risk overview
- **Applications** — Review documents, message applicants, request information, approve/reject with reasons, complete registration
- **Students** — Full student roster with at-risk flags
- **Programmes** — Academic programme and module catalogue
- **Email System** — Delivery log with provider errors, retry failed emails, sender settings
- **Reports** — Charts, tables and programme analytics
- **Audit Log** — Immutable record of all system actions
- **Messages** — Internal communication to any role

### For Lecturers
- **Dashboard** — At-a-glance view of modules, enrolled students, at-risk flags
- **My Modules** — Module details, announcements, student counts
- **Grades & Marks** — Record assessment results, view grade book per module
- **Attendance** — Take a register, view per-student attendance stats
- **At-Risk Students** — Review flagged students, log interventions, message students
- **Messages** — Full two-way messaging with students and support officers

### For Students
- **Dashboard** — Risk alert banner, today's classes, upcoming assessments, module overview
- **My Modules** — Enrolled module details, attendance bars, announcements
- **Timetable** — Weekly visual schedule grid
- **Results** — Grade book with weighted marks, feedback from lecturers
- **Messages** — Direct messaging with lecturers and success officers
- **Notifications** — Academic alerts, grade postings, support messages

### For Student Success Officers
- **Dashboard** — Prioritised risk case summary
- **At-Risk Cases** — Expandable case view with triggers, intervention history, log new actions
- **Interventions** — Full log of all actions taken across all students
- **Students** — Student cards with risk status, direct message button
- **Messages** — Contact students, view all conversations

---

## Student Early Warning Engine

The at-risk system uses configurable rules to flag students:

| Trigger | Example Rule |
|---------|-------------|
| Low marks | Average below 50% pass threshold |
| Attendance | Below 75% of sessions |
| Missed work | 2+ assignments outstanding |
| Declining trend | Mark average falling across assessments |

**Important:** Risk flags are prompts for human review only. They do not automatically affect a student's academic standing, graduation eligibility, or any other record. All flags must be reviewed by authorised staff.

---

## Communication System

UniSphere includes a full in-app messaging system:

- Students can text their lecturer directly from their portal
- Lecturers can message students individually or reply to queries
- Success officers can contact any student
- All messages are threaded by conversation
- Real-time toast notifications on send
- Unread badges on sidebar navigation

### Email delivery log (Admin → Email System)
- Every outbound email with its real delivery result and provider error
- Retry failed, non-sensitive messages (duplicates prevented by idempotency keys)
- Template overview and current sender settings

---

## Architecture

```
src/
├── main.jsx              # Entry point
├── App.jsx               # Router and layout composition
├── index.css             # Design system (CSS custom properties)
├── contexts/
│   ├── AuthContext.jsx   # Authentication state
│   └── DataContext.jsx   # Shared application data + actions
├── data/
│   └── seed.js           # All fictional demo data
├── components/
│   ├── Sidebar.jsx       # Role-aware navigation
│   ├── PageHeader.jsx    # Top bar with notifications bell
│   └── ToastStack.jsx    # Toast notification renderer
└── pages/
    ├── LoginPage.jsx
    ├── admin/            # 8 admin pages
    ├── lecturer/         # 6 lecturer pages
    ├── student/          # 6 student pages
    ├── success/          # 5 success officer pages
    └── shared/           # Shared notification page
```

### Technology Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, React Router 6 |
| Build | Vite |
| Charts | Recharts |
| Icons | Lucide React |
| Styling | Pure CSS (custom properties, no framework) |
| State | React Context API |
| Backend | Node.js, Express.js REST API |
| Database | Neon PostgreSQL (Serverless via `@neondatabase/serverless`) |
| Real-Time | Socket.io (bidirectional WebSockets) |
| Security | JWT (`jsonwebtoken`), Bcrypt password hashing (`bcryptjs`) |
| File Uploads | Multer (applications document verification) |
| Email | Nodemailer (SMTP + Ethereal test inbox) |
| Containerization | Docker (Alpine multi-stage build) |

---

## Design System

The UI uses a UniSphere-specific design language:

- **Navy** (`#0f1f3d`) — Primary brand, sidebar, headings
- **Gold** (`#d4a843`) — Active states, accents, awards
- **Surface** (`#f7f8fc`) — Page backgrounds
- **Sora** — Display typeface (headings, numbers)
- **Inter** — Body typeface (UI, labels, paragraphs)

---

## Fictional Data

All data in this system is completely fictional:
- Student names, IDs, programmes
- Assessment grades and attendance records
- Application details
- Risk cases and interventions
- Email addresses and messages

No real student or institutional data is used anywhere.

---

## Extending the System

### Add a new user role
1. Add to `USERS` in `src/data/seed.js`
2. Add navigation config to `NAV_CONFIG` in `Sidebar.jsx`
3. Add route guard to `App.jsx`
4. Create portal pages under `src/pages/<role>/`

### Add a new module or programme
Edit `MODULES` or `PROGRAMMES` in `src/data/seed.js`

### Connect a real backend
Replace the Context providers with API calls:
- `AuthContext.jsx` — swap `login()` for a real auth endpoint
- `DataContext.jsx` — swap in-memory state with `fetch()` / React Query

---

## Recommended Next Steps

1. **Backend** — ASP.NET Core Web API or Node/Express REST API
2. **Database** — PostgreSQL or SQL Server with the entity groups from the SRS
3. **Authentication** — JWT tokens, session management, MFA
4. **Real email** — SMTP relay (Mailpit for dev, SendGrid or Postfix for prod)
5. **Real-time** — Replace in-memory notifications with WebSockets or SignalR
6. **Testing** — Playwright for E2E, Vitest for unit tests
7. **Deployment** — Docker Compose + GitHub Actions CI/CD

---

## Documentation Index

| Document | Location |
|----------|----------|
| This README | `README.md` |
| SRS (requirements) | See the project specification document |
| Risk Engine design | See `SuccessRiskCases.jsx` + `DataContext.jsx` |
| Email system | See `AdminEmailSystem.jsx` + `DataContext.jsx` |
| Data model | See `src/data/seed.js` entity structures |

---

*UniSphere — Built to demonstrate professional full-stack university management software. All data is fictional.*
