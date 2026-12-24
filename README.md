# BriefReady

### AI-Powered Requirement Clarification & Scope Intelligence System
> *"Turning Unclear Client Requests into Structured, Reliable Project Briefs."*

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Render-46E3B7?style=for-the-badge&logo=render&logoColor=000)](https://brief-ready-1-c0ur.onrender.com)
[![Node.js](https://img.shields.io/badge/Node.js-Express-339933?style=for-the-badge&logo=nodedotjs&logoColor=fff)](https://nodejs.org/)
[![Gemini API](https://img.shields.io/badge/AI-Gemini%203.5%20Flash%20Lite-4285F4?style=for-the-badge&logo=googlegemini&logoColor=fff)](https://ai.google.dev/)
[![Hackathon](https://img.shields.io/badge/CodeUnited%20India-National%20Hackathon-1E3A8A?style=for-the-badge)](#team-algo-sphere)

**Team Algo Sphere** | Technocrats Institute of Technology Excellence (B.Tech AIML, 1st Year)

- **Live Web App:** https://brief-ready-1-c0ur.onrender.com  
  *(Hosted on Render's free tier — the first request after inactivity may take 30–50 seconds to wake up.)*
- **Source Repository:** https://github.com/sandeshnamdeo/Brief-Ready

---

## Visual Walkthrough (Demo Slideshow & Screens)

![BriefReady Live Walkthrough Slideshow](assets/demo-slideshow.gif)

| Screen | What It Shows |
| :--- | :--- |
| **1. Client Request Analyzer** | Paste raw client messages and select category-specific templates |
| **2. Brief Overview & Quote Verification** | Confirmed, Unclear, and Missing requirements backed by exact quote checks |
| **3. Editable Brief & Clarification Questions** | Inline editing with automatic versioning (`v1`, `v2`, ...) and prioritized questions |
| **4. Session History & Export** | Reopen saved analyses and export to PDF or Text for client sign-off |
---

## The Problem

Freelancers, UI/UX designers, software development teams, and small digital agencies regularly quote and start projects from informal, vague client messages like:

> *"I need a modern website for my business. It should look professional and be completed quickly."*

Unclear inputs create a chain reaction:
**Vague Request → Missing Specifications → Silent Assumptions → Scope Creep → Costly Rework.**

### Core Pain Points
- **Ambiguous Instructions:** Subjective words like *"modern"*, *"simple"*, *"professional"*, or *"ASAP"* mean different things to clients and builders.
- **Missing Requirements:** Critical details—exact page counts, launch deadlines, content ownership, integrations, and budgets—are omitted upfront.
- **Miscommunication & Scope Creep:** Unstated expectations surface mid-project, triggering avoidable revisions and shrinking margins.

### Industry Context
- **PMI Pulse of the Profession (2018):** Reported that **52% of projects** experienced scope creep.
- **BetterBriefs Project (2021):** Estimated that roughly **one-third of marketing budgets** may be wasted due to poor briefing.

*(Note: These published benchmarks come from broader project-management and marketing studies; direct freelancer validation is part of our next testing phase.)*

---

## Our Solution: Clarity Before Execution

**BriefReady does not assume missing information.** Instead of acting like a generic chatbot that fills in blanks with guesses, BriefReady acts as a **requirement clarity and verification system** that separates what is proven from what still needs client confirmation.

### How BriefReady Differs from Generic AI Chatbots

| Capability | Generic AI Chatbot | BriefReady |
| :--- | :--- | :--- |
| **Requirement Format** | Unstructured prose summaries | Structured brief with 12 core fields + category templates |
| **Gap Handling** | Blends guesses with client facts | Strict **Confirmed / Unclear / Missing** separation |
| **Hallucination Guardrail** | No automated source validation | Server-side **exact substring quote verification** |
| **Follow-Up Output** | Broad, generic reply drafts | Prioritized (`High` / `Medium` / `Low`) context-specific questions |
| **Scope Continuity** | One-off text response | Inline editable brief with automatic version tracking (`v1` → `v2`) |

---

## Key Features Implemented

- **Requirement Extraction:** Maps explicit client facts into 12 structured fields (`projectType`, `goals`, `features`, `pages`, `design`, `audience`, `functional`, `deliverables`, `deadline`, `budget`, `content`, `technical`).
- **Category-Specific Template Checks:** Dynamically evaluates domain-relevant requirements across **Website Development**, **Mobile Application**, **Graphic Design**, **Digital Marketing**, and **Other**.
- **Anti-Hallucination Evidence Verification:** Every `confirmed` requirement returned by the AI must include a verbatim `evidence` quote. Our backend checks `message.includes(evidence)`—any unverified claim is automatically downgraded to `unclear` (`flag: true`) and flagged in `alerts`.
- **Ambiguity & Missing-Field Detection:** Surfaces vague words (e.g., *"modern"*, *"quickly"*) with reasons, alongside missing project details that stay explicitly marked `"Not Specified"`.
- **Prioritized Clarification Questions:** Generates targeted follow-up questions categorized by *Design, Scope, Timeline, Budget, Audience, Content,* and *Technical*, with `Pending` / `Confirmed` / `Rejected` status controls.
- **Editable Brief, Versioning & Export:** Users can update extracted fields, template fields, and questions inline (auto-incrementing `version`), revisit past briefs in **History**, and export to **PDF** or **Text** for client sign-off.
**Clean Multi-View Workspace UI:** Sidebar navigation across Dashboard, Analyzer, Brief Overview, Detailed Brief, and History, tested end-to-end across local and live deployments.
---

## System Architecture & Verification Pipeline

```text
Browser UI (index.html)
        │
        │  POST /api/analyses { title, category, message }
        ▼
Express Backend (server.js on Render)
        │
        ├─► 1. Input Validation & Category Template Injection
        ├─► 2. Google Gemini API (gemini-3.5-flash-lite, JSON mode, temp 0.2)
        ├─► 3. Schema Normalization (safe defaults + "Not Specified" fallbacks)
        ├─► 4. Rule-Based Quote Verification (exact substring check)
        │       └─► Unverified claims ─► moved to "unclear" (flag: true) + "alerts"
        ▼
Versioned Session Store (numeric timestamp ID, v1+) ─► JSON Response to UI
```

---

## Tech Stack

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (`index.html`) | Workspace dashboard, analyzer, verification audit view, inline brief editor, PDF/text export |
| **Backend** | Node.js, Express (`^4.21.2`), `dotenv` (`^16.4.5`) | Static UI serving (`/`), REST API orchestration, schema normalization, rule-based quote verification |
| **AI Engine** | Google Gemini API (`v1beta` REST) — **`gemini-3.5-flash-lite`** | Structured JSON extraction, vague-term detection, prioritized clarification question generation |
| **Deployment** | Render (Node Web Service) | Unified full-stack hosting with secure server-side environment variables |

---

## REST API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Serves the BriefReady web application (`index.html`) |
| `GET` | `/api/analyses` | Returns all analyzed briefs from the active session store |
| `POST` | `/api/analyses` | Runs Gemini extraction + quote verification and stores a new `v1` brief |
| `GET` | `/api/analyses/:id` | Fetches a single brief by its numeric timestamp ID |
| `PATCH` | `/api/analyses/:id` | Updates `extraction`, `templateFields`, and/or `questions`, incrementing `version` |
| `POST` | `/api/analyses/import` | Bulk-imports briefs when the in-memory session store is empty |

### Example `POST /api/analyses` Request
```json
{
  "title": "Business website",
  "category": "Website Development",
  "message": "I need a modern website for my business. It should look professional and be completed quickly."
}
```

---

## Responsible AI, Security & Privacy

- **Server-Side Secret Isolation:** `GEMINI_API_KEY` is stored strictly in server environment variables (`.env` locally, Render Environment Variables in production) and is never sent to or exposed in the browser.
- **Zero Unverified Confirmations:** Automated substring verification prevents hallucinated requirements from appearing as confirmed client facts.
- **Minimal Data Retention:** The current MVP uses ephemeral in-memory session storage (`store`)—no client messages are persisted in an external database; data clears automatically on server restart.
- **Human-in-the-Loop Control:** Freelancers review, edit, confirm, or reject every extracted item and question before sharing a brief with clients.

---

## Project Structure

```text
Brief-Ready/
├── assets/               # Demo slideshow GIF & application screenshots
├── index.html            # Frontend workspace UI
├── server.js             # Express API, Gemini integration & quote verification
├── package.json          # Project metadata, scripts & dependencies
├── .gitignore            # Excludes node_modules/, .env, logs
└── README.md             # Project documentation
```

---

## Run Locally

### Prerequisites
- [Node.js](https://nodejs.org/) (v18 or higher)
- A [Google AI Studio](https://aistudio.google.com/apikey) API key

### Setup Steps
1. **Clone the repository:**
   ```bash
   git clone [https://github.com/sandeshnamdeo/Brief-Ready.git](https://github.com/sandeshnamdeo/Brief-Ready.git)
   cd Brief-Ready
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Create a `.env` file in the project root:**
   ```env
   GEMINI_API_KEY=your_google_ai_studio_api_key
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```

4. **Start the server:**
   ```bash
   npm start
   ```

5. Open **`http://localhost:3000`** in your browser.

---

## Roadmap & Upcoming Enhancements

- **Automated Numeric Contradiction Detection:** Dedicated cross-checking for conflicting specs (e.g., *"3-page site"* vs. *"all 5 pages live"*).
- **Primary Freelancer User Testing:** Structured validation surveys and usability audits with practicing freelancers and designers.
- **Optional Persistent Workspace & Session Clear Controls:** User-controlled saved projects with one-click data deletion.

---

## Team Algo Sphere

**Institution:** Technocrats Institute of Technology Excellence | **Program:** B.Tech AIML (1st Year)

| Name | Role | Key Contributions |
| :--- | :--- | :--- |
| **Sandesh Namdeo** | Team Leader | Backend architecture (`server.js`), Express REST API, Gemini API integration, evidence verification guardrails, Render deployment, frontend integration, presenting |
| **Rajnandini Kumari** | Team Member | Frontend (`index.html`), UI/UX design, workflow testing, presenting |

---

## AI Tools Disclosure

- **Google Gemini API (`gemini-3.5-flash-lite`)** powers live server-side requirement extraction, ambiguity detection, and clarification question generation inside BriefReady.
- AI assistants (Gemini and Claude) were used to assist with planning, copy refinement, and debugging guidance. All product, architectural, and implementation decisions are owned by **Team Algo Sphere**.
