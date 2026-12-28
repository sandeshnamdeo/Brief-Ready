# BriefReady â€” Clarify Early. Never Assume.

[![Backend Tests](https://github.com/sandeshnamdeo/Brief-Ready/actions/workflows/test.yml/badge.svg)](https://github.com/sandeshnamdeo/Brief-Ready/actions/workflows/test.yml)
![Node.js](https://img.shields.io/badge/Node.js-22.x-339933?logo=node.js&logoColor=white)
![MongoDB Atlas](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![Lighthouse Accessibility](https://img.shields.io/badge/Lighthouse_Accessibility-100%2F100-059669)
![Lighthouse Best Practices](https://img.shields.io/badge/Lighthouse_Best_Practices-100%2F100-059669)

**BriefReady** is an AI-powered requirement clarification and scope intelligence workspace for freelancers and agencies. Paste a messy WhatsApp, email, or Slack client request and BriefReady extracts structured specifications, verifies every confirmed claim against the client's exact words, flags hidden contradictions, scores scope risk deterministically, reconciles follow-up client replies (`v1 â†’ v2`), and generates tokenized read-only client sign-off links.

* **Live Production App (No Login Required):** https://brief-ready-1-c0ur.onrender.com
* **Event:** CodeUnited India 2026 National Hackathon â€” Round 3 ("The Finish")
* **Team:** Team Algo Sphere (Technocrats Institute of Technology Excellence)

<p align="center">
  <img src="assets/round3/demo.gif" alt="BriefReady End-to-End Product Walkthrough" width="100%" />
</p>
<p align="center"><em>End-to-end walkthrough: Private MongoDB Workspace ? AI Consent Gate ? Explainable Risk & Contradictions ? Multi-Turn Scope Creep Diff (v1 ? v2) ? Quote-Verified Brief ? Read-Only Client Sign-Off</em></p>


---

## 60-Second Judge Quick-Start (Zero Typing Required)

1. Open **https://brief-ready-1-c0ur.onrender.com** and confirm the bottom-left pill shows **DB Connected (MongoDB)**.
2. Click **Analyze New Request â†—** â†’ select **Preset 1: Conflicting Website Brief (High Risk)**.
3. Tick the **AI & Storage Disclosure** consent checkbox â†’ click **Analyze Client Request â†—** *(note: first request after idle on Render free tier may wake up for ~30â€“50s with an inline status notice)*.
4. Review the **Explainable Scope Risk** breakdown, **Side-by-Side Contradiction Cards** (`Statement A VS Statement B`), and **Quote-Verified Requirements**.
5. Click **Reconcile Client Reply â†’** â†’ click **Load Sample Client Reply (Demo)** â†’ click **Verify Reply & Update Brief** to inspect the **`v1 â†’ v2` Diff Table**, **Auto-Resolved Questions**, and amber **Scope Creep Alert Banner**.
6. Click **Share with Client** â†’ **Open Client View â†—** to test the standalone read-only `/share/:token` brief (including **Copy Open Questions** and **Print / Save PDF**), then test **Revoke Link** or **Delete Brief**.

---

## What's Delivered in Round 3 (All 3 Committed Improvements)

### 1. Hybrid Contradiction Detection & Explainable Scope Risk (`0â€“100`)
* **Hybrid Verification:** Combines deterministic regex/numeric conflict detection (conflicting budgets, timelines, page counts, and technical scope) with Gemini semantic contradiction extraction, preserving verbatim `quoteA` and `quoteB` proof.
* **Deterministic Risk Math:** Computes an explainable `0â€“100` score (`Low` / `Medium` / `High`) with an itemized point breakdown across contradictions, missing core specifications, vague terms, and scope creepâ€”never an opaque black-box score.
* **Zero-Hallucination Quote Verification:** Every AI-confirmed requirement is verified against the client's exact message; unsupported claims are automatically downgraded to **Unverified Claim** for human review.

### 2. Multi-Turn Client Reply Reconciliation & Version Diffing (`v1 â†’ v2`)
* Paste a client's follow-up reply into **Reconcile & Diff** to automatically update structured fields, resolve pending clarification questions with verbatim client quotes, detect newly introduced unquoted features (**Scope Creep Alerts**), and record a full `v1 â†’ v2` field-by-field diff and version timeline.

### 3. Persistent MongoDB Workspace, Privacy Controls & Read-Only Sharing (`/share/:token`)
* **MongoDB Atlas Persistence:** Briefs, version history, and share tokens survive server restarts and deployments.
* **Privacy & Zero-Login Workspace Isolation:** Every browser automatically receives a cryptographic `X-Workspace-Id` so MongoDB queries strictly isolate each user?s briefs (cross-workspace access returns `404`) without requiring sign-up. Paired with an explicit pre-analysis AI consent gate, server-side API keys, single-brief deletion, and full workspace wipe.
* **Tokenized Read-Only Client View:** `POST /api/analyses/:id/share` generates a cryptographic read-only URL (`/share/:token`) that strips private raw chat logs and internal edit history while giving clients a clean Print-to-PDF sign-off brief. Links can be regenerated or revoked anytime (`DELETE /api/analyses/:id/share`).

---

## Product Walkthrough & Visual Proof

Click any screenshot below to view full resolution.

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>1. Private MongoDB Dashboard</strong><br />
      <sub>Live KPIs, risk/conflict badges, and green <code>DB Connected (MongoDB)</code> status with zero-login <code>X-Workspace-Id</code> isolation.</sub><br /><br />
      <img src="assets/round3/01-dashboard.png" alt="BriefReady Dashboard with live MongoDB status" width="100%" />
    </td>
    <td width="50%" valign="top">
      <strong>2. One-Click Judge Presets & AI Consent Gate</strong><br />
      <sub>Explicit pre-analysis AI & storage disclosure enforced on both frontend and backend before Gemini runs.</sub><br /><br />
      <img src="assets/round3/02-analyzer-consent.png" alt="Analyzer with demo presets and AI consent checkbox" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>3. Explainable Scope Risk & Side-by-Side Contradictions</strong><br />
      <sub>Deterministic 0?100 risk breakdown paired with verbatim <code>Statement A VS Statement B</code> conflict proof.</sub><br /><br />
      <img src="assets/round3/03-risk-contradictions.png" alt="Explainable Scope Risk breakdown and contradiction cards" width="100%" />
    </td>
    <td width="50%" valign="top">
      <strong>4. Multi-Turn Reconciliation, v1 ? v2 Diff & Scope Creep</strong><br />
      <sub>Follow-up client replies auto-resolve questions with verbatim proof while flagging unrequested additions in amber.</sub><br /><br />
      <img src="assets/round3/04-reconcile-diff-creep.png" alt="Multi-turn reconciliation v1 to v2 diff and scope creep alert" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>5. Detailed Brief & Quote-Verified Proof</strong><br />
      <sub>Completeness score ring and confirmed requirements verified word-for-word against the client message.</sub><br /><br />
      <img src="assets/round3/05-detailed-brief.png" alt="Detailed Brief with completeness score and verbatim quote proof" width="100%" />
    </td>
    <td width="50%" valign="top">
      <strong>6. Tokenized Read-Only Client Sign-Off Link</strong><br />
      <sub>Standalone <code>/share/:token</code> view strips raw chat text, workspace IDs, and destructive controls.</sub><br /><br />
      <img src="assets/round3/06-share-readonly.png" alt="Read-only client share view" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="center">
      <div align="left">
        <strong>7. Mobile Responsive Layout (390?844)</strong><br />
        <sub>Collapsible drawer navigation and stacked cards with zero horizontal overflow.</sub><br /><br />
      </div>
      <img src="assets/round3/07-mobile-responsive.png" alt="Mobile responsive workspace layout" width="240" />
    </td>
    <td width="50%" valign="top">
      <strong>8. Production Lighthouse Audit Proof</strong><br />
      <sub>Verified live Render deployment achieving <strong>100/100 Accessibility</strong> and <strong>100/100 Best Practices</strong>.</sub><br /><br />
      <img src="assets/round3/08-audit-result.jpg" alt="Lighthouse audit results showing 100 Accessibility and 100 Best Practices" width="100%" />
    </td>
  </tr>
</table>

---

## Architecture & Repository Layout

BriefReady runs as a unified, zero-framework-bloat **Node.js + Express** server with modular **ES6 Vanilla JavaScript** and **WCAG 2.1 AA CSS** (including self-hosted `jsPDF` to avoid third-party CDN tracking warnings).

```text
Brief-Ready/
â”œâ”€â”€ server.js                      # Express API, static asset serving, security & validation
â”œâ”€â”€ index.html                     # WCAG 2.1 AA modular workspace shell
â”œâ”€â”€ src/
â”‚   â”œâ”€â”€ db/mongo.js                # MongoDB Atlas connection & fallback handling
â”‚   â”œâ”€â”€ models/Analysis.js         # Mongoose schema (versionHistory, shareToken, scopeRisk)
â”‚   â””â”€â”€ services/
â”‚       â”œâ”€â”€ gemini.js              # Gemini extraction & reconciliation prompt pipeline
â”‚       â”œâ”€â”€ verifier.js            # Strict quote verification & hallucination downgrade
â”‚       â”œâ”€â”€ contradiction.js       # Hybrid deterministic + semantic conflict detector
â”‚       â”œâ”€â”€ riskScorer.js          # Deterministic 0-100 Explainable Scope Risk engine
â”‚       â””â”€â”€ reconciler.js          # Multi-turn reply reconciliation, diff & scope creep
â”œâ”€â”€ public/
â”‚   â”œâ”€â”€ share.html                 # Standalone read-only client brief & Print-to-PDF page
â”‚   â”œâ”€â”€ css/
â”‚   â”‚   â”œâ”€â”€ tokens.css             # WCAG 2.1 AA verified color & typography tokens
â”‚   â”‚   â””â”€â”€ app.css                # Responsive workspace, cards, modals & mobile reflow
â”‚   â””â”€â”€ js/
â”‚       â”œâ”€â”€ api.js                 # Fetch wrapper with 65s timeout & 4.5s cold-start UX
â”‚       â”œâ”€â”€ utils.js               # XSS escaping, completeness math, toasts & focus trap
â”‚       â”œâ”€â”€ presets.js             # 3 judge demo presets + sample follow-up reply
â”‚       â”œâ”€â”€ ui-risk.js             # Scope Risk gauge & side-by-side Contradiction cards
â”‚       â”œâ”€â”€ ui-reconcile.js        # Reconcile panel, v1->v2 Diff & Scope Creep callout
â”‚       â”œâ”€â”€ ui-modals.js           # Accessible Delete, Clear Workspace & Share modals
â”‚       â”œâ”€â”€ app.js                 # Main controller, routing, state & PDF/TXT export
â”‚       â””â”€â”€ vendor/jspdf.umd.min.js# Self-hosted jsPDF (zero third-party tracking warnings)
â”œâ”€â”€ tests/
â”‚   â””â”€â”€ backend.test.js            # 11 automated node:test API, privacy & service verification checks
â”œâ”€â”€ .github/workflows/test.yml     # Automated GitHub Actions CI pipeline
â”œâ”€â”€ docs/testing-log.md            # Automated test results, QA matrix & usability log
â””â”€â”€ assets/round3/                 # Demo walkthrough GIF & 8 Round 3 screenshots / Lighthouse audit proof
```

---

## API Overview

| Method & Endpoint | Purpose |
| :--- | :--- |
| `GET /api/health` | Server uptime, active model, and MongoDB connection status |
| `GET /api/analyses` | List all saved briefs (`{ items: [...] }`) newest first |
| `POST /api/analyses` | Analyze a client message (requires `consentAccepted: true`, 5â€“12,000 chars) |
| `GET /api/analyses/:id` | Fetch a single brief with full `versionHistory` |
| `PATCH /api/analyses/:id` | Save inline specification/question edits, recompute risk, bump version |
| `POST /api/analyses/:id/reconcile` | Reconcile client follow-up reply (5â€“8,000 chars), return `lastDiff` & scope creep |
| `POST /api/analyses/:id/share` | Generate or regenerate a tokenized read-only `/share/:token` link |
| `DELETE /api/analyses/:id/share` | Revoke an active public share link immediately |
| `GET /api/share/:token` | Public sanitized read-only brief payload (`404` when revoked/deleted) |
| `DELETE /api/analyses/:id` | Permanently delete a single brief |
| `DELETE /api/analyses?confirm=true` | Permanently clear all saved briefs |

---

## Testing, Accessibility & Quality Proof

* **Automated Backend Suite:** `11/11` tests passing via `npm test` (`node:test`), including automated cross-workspace isolation verification, running on every push via GitHub Actions CI.
* **Google Lighthouse Audit (Live Render Production):**
  * **Performance:** `100 / 100`
  * **Accessibility:** `100 / 100` (WCAG 2.1 AA contrast, skip-to-content, semantic landmarks, linked labels, modal focus traps, `aria-live` announcements, and Color + Icon + Text pairing)
  * **Best Practices:** `100 / 100` (Zero console errors, zero third-party tracking warnings, strict XSS escaping)
  * **SEO:** `100 / 100`
* **Live Production QA & Usability Study:** Full verification logs and peer feedback fixes are documented in [`docs/testing-log.md`](docs/testing-log.md).

---

## Privacy, Security & Responsible AI Design

* **Zero Client-Side Secrets:** The Google Gemini API key and MongoDB URI are stored strictly in server environment variables.
* **Explicit Pre-Analysis Consent:** Users must acknowledge AI processing and database storage before any client text is transmitted (enforced in both UI and `POST /api/analyses`).
* **User-Controlled Lifecycle:** Single-brief deletion, full workspace clearing, and instant share-link revocation give users complete control over stored text.
* **Human-in-the-Loop Verification:** BriefReady never auto-sends messages to clientsâ€”every confirmed requirement displays its verbatim client quote, unverified claims are auto-downgraded, and freelancers remain the final decision-maker.

---

## Known Limitations & Future Roadmap

### Current Limitations
* **Free-Tier Cold Starts:** Render's free hosting sleeps after inactivity (~30â€“50s first wake-up), mitigated with a 4.5s cold-start banner and 65s timeout + Retry flow.
* **Browser-Scoped Anonymous Workspaces:** Workspaces are isolated per browser via `X-Workspace-Id` so judges get private, zero-login testing immediately; cross-device syncing requires accounts (Phase 1 roadmap).
* **Plain-Text Input Only:** Currently accepts pasted text/chat threads rather than direct PDF/DOCX/audio uploads.

### Post-Hackathon Roadmap
1. **Phase 1 (Accounts & Workspaces):** Email/OAuth authentication with per-freelancer isolated workspaces and custom agency branding on shared briefs.
2. **Phase 2 (Multi-Modal Ingestion):** Direct upload of PDF RFPs, WhatsApp chat exports, and discovery call transcripts.
3. **Phase 3 (Client Sign-Off & Integrations):** One-click client approval timestamps on `/share/:token` plus Notion, Linear, and Slack exports.

---

## Local Setup

```bash
git clone [https://github.com/sandeshnamdeo/Brief-Ready.git](https://github.com/sandeshnamdeo/Brief-Ready.git)
cd Brief-Ready
npm install
cp .env.example .env   # Add GEMINI_API_KEY and optional MONGODB_URI
npm test               # Run all 11 automated backend tests
npm start              # Open http://localhost:3000
```

---

## Team Algo Sphere

* **Sandesh Namdeo (`sandeshnamdeo`)** â€” Team Leader, Backend Architecture, AI Verification & Reconciliation Pipeline, MongoDB Atlas, DevOps/CI, Full-Stack Round 3 Integration & QA
* **Rajnandini Kumari (`rajnandini2302`)** â€” Frontend / UI-UX & Presentation Collaborator