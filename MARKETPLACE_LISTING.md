# ClearCapacity — monday.com App Marketplace Listing

> Ready to copy-paste into the monday.com Developer Center. Local only — nothing has been pushed, deployed, or submitted yet.

## Basic Information
- **App Name:** ClearCapacity — Team Capacity & Workload Planner
- **Vendor / Public Name:** Day in Portugal (Pedro Carvalho)
- **Support Email:** dayinportugal@gmail.com
- **Category:** Resource Management, Project Management, Productivity
- **Tagline (≤ 80 chars):** Spot overloaded weeks, track PTO, and rebalance monday.com tasks in 1 click.

## Short Description
Turn any monday.com board into a live weekly team capacity matrix. Automatically distribute effort hours across business days, subtract PTO and part-time hours, and act on ranked 1-click rebalance suggestions—hosted 100% on monday code.

## Long Description
Delivery teams run sprints, client projects, and operations inside monday.com, yet spotting who is overloaded next week—and who actually has room to help—still requires manual spreadsheets or expensive add-ons.

**ClearCapacity** adds a native Vibe Design System Board View directly to your monday.com boards:

- **Weekly Capacity Matrix:** Automatically distributes Timeline effort hours evenly across Monday–Friday business days (excluding weekends) and maps single-day Due Dates to the exact ISO week. Color-coded thresholds highlight Available (<70%), Balanced (70–95%), and Overloaded (>95%) weeks at a glance.
- **Click-to-Inspect Workload Detail:** Click any person × week cell to inspect every contributing item, its weekly hour share, status, priority, and dates.
- **Ranked 1-Click Rebalance Suggestions:** Whenever a teammate crosses 95% utilization (or has work assigned during full-week PTO), ClearCapacity identifies movable tasks and pairs them with same-role teammates who have spare capacity in the same week. Click **Reassign & Recalculate** to update the Owner column on monday.com immediately.
- **Per-Member Capacity & PTO Overrides:** Customize weekly hours per teammate (e.g., 40h full-time, 32h part-time) and log PTO or public holiday hours per date. Available hours and utilization recalculate in real time.
- **RFC 4180 CSV Export:** Export the full multi-week capacity matrix for leadership reviews or client reporting with formula-injection protection.
- **Zero-Egress monday code Architecture:** Runs 100% on monday.com's official **monday code** runtime and account-isolated **monday Storage**. Your board data never leaves monday.com.

## Keywords
`resource management`, `capacity planning`, `workload planner`, `team utilization`, `pto tracker`, `workload balancing`, `sprint capacity`, `agency resource planner`

## Pricing Tiers (Flat Workspace Pricing in €)
All paid plans include a **14-day free trial** and are billed through monday.com.

| Plan | Price | Team Members | Boards | Key Features |
| :--- | :--- | :--- | :--- | :--- |
| **Free** | **€0 / month** | Up to 5 | 1 board | Weekly capacity matrix, business-day effort split, rebalance suggestions, CSV export |
| **Pro** | **€19 / month** | Up to 25 | Unlimited | Everything in Free + unlimited boards, per-member capacity & PTO overrides, standard email support |
| **Business** | **€49 / month** | Unlimited | Unlimited | Everything in Pro + unlimited members, full PTO & holiday calendars, priority email support |

## OAuth Scopes & Justification
- `boards:read` — Read board columns and items (People, Numbers, Timeline, Date, Status) on demand to compute weekly capacity and utilization.
- `boards:write` — Update an item's Owner (People) column strictly when a user clicks "Reassign & Recalculate" on a rebalance suggestion.

## Security & Privacy Questionnaire Answers
- **Where is the backend hosted?** 100% on `monday code` (monday.com's official serverless runtime). Zero external servers, zero external databases, €0 external infrastructure cost.
- **Where is customer configuration stored?** Inside account-isolated `@mondaycom/apps-sdk` `Storage` (`{ shared: false }`). Board items are never persisted outside monday.com.
- **How are requests authenticated?** Every Board View API request verifies monday.com's signed JWT session token (`MONDAY_CLIENT_SECRET`); lifecycle webhooks verify `MONDAY_SIGNING_SECRET`.
- **Do you use third-party trackers or sell data?** No. Zero third-party analytics, zero data egress.

## Public URLs (Planned GitHub Pages — `dayinportugal-coder/clearcapacity-monday`)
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
- **Screenshots (1280×800):**
  1. `assets/screenshots/01-capacity-matrix.png` — Weekly Capacity Matrix with 8 team members, 4 ISO weeks, KPI summary, and plan switcher
  2. `assets/screenshots/02-cell-workload-detail.png` — Workload detail modal showing contributing items for an overloaded week
  3. `assets/screenshots/03-rebalance-suggestions.png` — Ranked Rebalance Suggestions with same-role matching and 1-click Reassign
  4. `assets/screenshots/04-team-pto-settings.png` — Team weekly capacity editor and PTO/holiday override manager
