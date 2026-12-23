# ClearCapacity — Team Capacity & Workload Planner for monday.com

A native monday.com Board View micro-app built on **monday code** (€0 infrastructure) and `@mondaycom/apps-sdk` `Storage`.

## Features
- **Weekly Capacity Matrix:** Distributes item effort hours across ISO weeks using Monday–Friday business days (excluding weekends) or single-day Due Dates.
- **PTO & Part-Time Overrides:** Customize weekly hours per member (default 40h) and subtract PTO/holiday hours—including clean handling of 0h full-week PTO edge cases.
- **Ranked Rebalance Suggestions:** Pairs overloaded tasks with same-role teammates who have spare capacity in the same week, with 1-click reassignment via monday.com GraphQL.
- **Plan Quotas (Flat Pricing in €):** Free (up to 5 members / 1 board) · Pro **€19/month** (up to 25 members, unlimited boards) · Business **€49/month** (unlimited members & PTO calendars).
- **RFC 4180 CSV Export:** Formula-injection-safe export of the multi-week capacity matrix.

## Architecture (€0 Infrastructure)
- **Runtime:** Node.js + Express deployed to `monday code` (`mapps code:push`).
- **Storage:** Account-isolated `@mondaycom/apps-sdk` `Storage` with in-memory fallback for local dev/tests.
- **Static Docs & Interactive Sandbox:** `docs/` ready for GitHub Pages at `https://dayinportugal-coder.github.io/clearcapacity-monday/`.

## Local Development & Tests
```bash
npm install
npm test
npm start
```

## Publisher & Support
- **Publisher:** Day in Portugal (Pedro Carvalho)
- **Support:** dayinportugal@gmail.com
