# ClearCapacity — monday.com App Marketplace Listing

> Ready to copy-paste into the monday.com Developer Center.

## Basic Information
- **App Name:** ClearCapacity — AI Team Capacity & Workload Planner
- **Vendor / Public Name:** Day in Portugal (Pedro Carvalho)
- **Support Email:** dayinportugal@gmail.com
- **Category:** Resource Management, Project Management, AI & Productivity
- **Tagline (≤ 80 chars):** AI capacity advisor, PTO simulator, and 1-click monday.com workload rebalancer.

## Short Description
Turn any monday.com board into a live weekly team capacity matrix with a built-in AI Capacity Advisor & monday Sidekick Skill. Distribute effort across business days, ask natural-language workload questions, simulate PTO, and apply ranked 1-click rebalances—hosted 100% on monday code.

## Long Description
Delivery teams run sprints, client projects, and operations inside monday.com, yet spotting who is overloaded next week—and who actually has room to help—still requires manual spreadsheets or expensive add-ons.

**ClearCapacity** adds a native Vibe Design System Board View and **monday Sidekick Skill** directly to your monday.com boards:

- **AI Capacity Advisor & monday Sidekick Skill (Zero-Egress):** Ask natural-language capacity questions directly inside the board view or via monday Sidekick—such as *"Who can absorb 12h of work next week?"*, *"Show overloaded people this sprint"*, or *"Simulate 1 day PTO for Ana"*. Get instant, deterministic answers backed by live board data with zero external data egress.
- **Smart Workload Rebalancer (>100% → <65%):** Automatically scans overloaded (>100% capacity) and underutilized (<65% capacity) team members across weeks and generates ranked, actionable task reassignment proposals with exact before/after utilization % impact. Click **Apply Rebalance Proposal** to update the Owner column on monday.com immediately.
- **Weekly Capacity Matrix:** Automatically distributes Timeline effort hours evenly across Monday–Friday business days (excluding weekends) and maps single-day Due Dates to the exact ISO week. Color-coded thresholds highlight Available (<70%), Balanced (70–95%), and Overloaded (>95%) weeks at a glance.
- **Click-to-Inspect Workload Detail:** Click any person × week cell to inspect every contributing item, its weekly hour share, status, priority, and dates.
- **Per-Member Capacity & PTO Overrides:** Customize weekly hours per teammate (e.g., 40h full-time, 32h part-time) and log PTO or public holiday hours per date. Available hours and utilization recalculate in real time.
- **RFC 4180 CSV Export:** Export the full multi-week capacity matrix for leadership reviews or client reporting with formula-injection protection.
- **Zero-Egress monday code Architecture:** Runs 100% on monday.com's official **monday code** runtime and account-isolated **monday Storage**. Your board data never leaves monday.com.

## AI & monday Sidekick Capabilities
- **Skill ID:** `clearcapacity.ai_capacity_advisor`
- **Endpoints:** `POST /api/assistant/query`, `POST /api/assistant/rebalance`, `POST /api/assistant/sidekick`
- **Architecture:** Deterministic zero-egress AI engine running natively on `monday code` (€0 external API cost, zero PII sent to third-party LLM providers).

## Demo Video
- **Local Asset:** `assets/clearcapacity-demo.mp4` (1920×1080 H.264/AAC, narrated in English, -14 LUFS)
- **Public Video Link:** https://raw.githubusercontent.com/dayinportugal-coder/clearcapacity-monday/main/assets/clearcapacity-demo.mp4

## Keywords
`resource management`, `ai capacity planning`, `monday sidekick`, `workload planner`, `team utilization`, `pto simulator`, `workload balancing`, `sprint capacity`, `agency resource planner`

## Pricing Tiers (Flat Workspace Pricing in €)
All paid plans include a **14-day free trial** and are billed through monday.com.

| Plan | Price | Team Members | Boards | Key Features |
| :--- | :--- | :--- | :--- | :--- |
| **Free** | **€0 / month** | Up to 5 | 1 board | Weekly capacity matrix, AI Capacity Advisor & Sidekick Skill, rebalance proposals, CSV export |
| **Pro** | **€19 / month** | Up to 25 | Unlimited | Everything in Free + unlimited boards, per-member capacity & PTO overrides, standard email support |
| **Business** | **€49 / month** | Unlimited | Unlimited | Everything in Pro + unlimited members, full PTO & holiday calendars, priority email support |

## OAuth Scopes & Justification
- `boards:read` — Read board columns and items (People, Numbers, Timeline, Date, Status) on demand to compute weekly capacity, utilization, and AI recommendations.
- `boards:write` — Update an item's Owner (People) column strictly when a user clicks "Reassign & Recalculate" or "Apply Rebalance Proposal".

## Security & Privacy Questionnaire Answers
- **Where is the backend hosted?** 100% on `monday code` (monday.com's official serverless runtime). Zero external servers, zero external databases, €0 external infrastructure cost.
- **Where is customer configuration stored?** Inside account-isolated `@mondaycom/apps-sdk` `Storage` (`{ shared: false }`). Board items are never persisted outside monday.com.
- **How are requests authenticated?** Every Board View & AI Advisor API request verifies monday.com's signed JWT session token (`MONDAY_CLIENT_SECRET`); lifecycle webhooks verify `MONDAY_SIGNING_SECRET`.
- **Do you send customer data to external AI providers or trackers?** No. The AI Capacity Advisor & Sidekick Skill run deterministically inside `monday code` with zero third-party data egress.

## Public URLs (GitHub Pages — `dayinportugal-coder/clearcapacity-monday`)
- **Landing Page:** https://dayinportugal-coder.github.io/clearcapacity-monday/
- **Interactive Demo:** https://dayinportugal-coder.github.io/clearcapacity-monday/demo.html
- **Documentation:** https://dayinportugal-coder.github.io/clearcapacity-monday/docs.html
- **Pricing:** https://dayinportugal-coder.github.io/clearcapacity-monday/pricing.html
- **Security:** https://dayinportugal-coder.github.io/clearcapacity-monday/security.html
- **Privacy Policy:** https://dayinportugal-coder.github.io/clearcapacity-monday/privacy.html
- **Terms of Service:** https://dayinportugal-coder.github.io/clearcapacity-monday/terms.html
- **Support:** https://dayinportugal-coder.github.io/clearcapacity-monday/support.html

## Visual Assets Included
- **App Icon:** `assets/icon.svg` and `assets/icon-512.png` (512×512)
- **Marketplace Card:** `assets/card-592x348.png` (exact **592×348**)
- **Gallery Screenshots (1920×960):**
  1. `assets/screenshots-1920x960/01-capacity-matrix.png` — Weekly Capacity Matrix with 8 team members, 4 ISO weeks, KPI summary, and plan switcher
  2. `assets/screenshots-1920x960/02-ai-capacity-advisor.png` — AI Capacity Advisor & monday Sidekick Skill with smart rebalance proposals and before/after % impact
  3. `assets/screenshots-1920x960/03-ai-pto-simulator.png` — Natural-language AI PTO Simulator & Q&A ("Simulate 1 day PTO for Ines") with Sidekick Skill JSON
  4. `assets/screenshots-1920x960/04-team-pto-settings.png` — Per-member weekly capacity editor & PTO/holiday override manager
- **Demo Video:** `assets/clearcapacity-demo.mp4` (1920×1080 H.264/AAC, 30 fps, narrated with `en-US-BrianNeural` +5%, -14 LUFS)
