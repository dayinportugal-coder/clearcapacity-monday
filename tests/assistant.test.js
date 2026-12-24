import { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { calculateWeeklyCapacity } from "../src/services/capacityEngine.js";
import {
  buildSmartRebalancePlan,
  answerCapacityQuery,
  handleSidekickSkill,
} from "../src/services/assistant.js";
import { createApp } from "../src/app.js";

const SAMPLE_MEMBERS = [
  { id: "m1", name: "Ana Silva", role: "Frontend Engineer", weeklyHours: 40, color: "#0073EA" },
  { id: "m2", name: "Lucas Mendes", role: "Frontend Engineer", weeklyHours: 40, color: "#00C875" },
  { id: "m3", name: "Sofia Costa", role: "Product Designer", weeklyHours: 32, color: "#A25DDC" },
  { id: "m4", name: "Daniel Rocha", role: "Backend Engineer", weeklyHours: 40, color: "#FDAB3D" },
];

const SAMPLE_ITEMS = [
  // Week 1 (2026-01-05 to 2026-01-09, 2026-W02): Ana has 48h (120% overloaded), Lucas has 20h (50% underutilized)
  { id: "it1", name: "Checkout Flow Refactor", ownerId: "m1", effortHours: 24, timelineFrom: "2026-01-05", timelineTo: "2026-01-09", status: "Working on it", priority: "High" },
  { id: "it2", name: "Design System Audit", ownerId: "m1", effortHours: 16, timelineFrom: "2026-01-05", timelineTo: "2026-01-09", status: "Working on it", priority: "Medium" },
  { id: "it3", name: "Mobile Nav Polish", ownerId: "m1", effortHours: 8, timelineFrom: "2026-01-05", timelineTo: "2026-01-09", status: "Working on it", priority: "Low" },
  { id: "it4", name: "Dashboard Charts", ownerId: "m2", effortHours: 20, timelineFrom: "2026-01-05", timelineTo: "2026-01-09", status: "Working on it", priority: "Medium" },
  { id: "it5", name: "Onboarding Prototypes", ownerId: "m3", effortHours: 28, timelineFrom: "2026-01-05", timelineTo: "2026-01-09", status: "Working on it", priority: "High" },
  // Week 2 (2026-01-12 to 2026-01-16, 2026-W03): Ana 32h (80%), Lucas 16h (40% -> 24h spare), Daniel 20h (50% -> 20h spare)
  { id: "it6", name: "Billing UI Integration", ownerId: "m1", effortHours: 32, timelineFrom: "2026-01-12", timelineTo: "2026-01-16", status: "Working on it", priority: "High" },
  { id: "it7", name: "Accessibility Fixes", ownerId: "m2", effortHours: 16, timelineFrom: "2026-01-12", timelineTo: "2026-01-16", status: "Working on it", priority: "Medium" },
  { id: "it8", name: "Webhook Retries", ownerId: "m4", effortHours: 20, timelineFrom: "2026-01-12", timelineTo: "2026-01-16", status: "Working on it", priority: "Medium" },
];

const START_DATE = "2026-01-05";

describe("assistant — Smart Workload Rebalancer", () => {
  it("scans >100% overloaded and <65% underutilized slots and produces ranked proposals with before/after %", () => {
    const matrix = calculateWeeklyCapacity({
      members: SAMPLE_MEMBERS,
      items: SAMPLE_ITEMS,
      ptoEntries: [],
      startDate: START_DATE,
      weekCount: 4,
    });

    const plan = buildSmartRebalancePlan({ matrix });
    assert.ok(plan.overloadedMembers.length >= 1, "should find Ana overloaded in W02");
    assert.equal(plan.overloadedMembers[0].memberName, "Ana Silva");
    assert.equal(plan.overloadedMembers[0].utilizationPct, 120);
    assert.ok(plan.underutilizedMembers.length >= 1, "should find underutilized slots");
    assert.ok(plan.proposals.length >= 1, "should generate ranked proposals");

    const top = plan.proposals[0];
    assert.equal(top.fromMemberId, "m1");
    assert.equal(top.toMemberId, "m2", "should prioritize same-role underutilized teammate Lucas");
    assert.equal(top.roleMatch, true);
    assert.equal(top.targetWasUnderutilized, true);
    assert.equal(top.fromUtilBefore, 120);
    assert.ok(top.fromUtilAfter < 120);
    assert.ok(top.toUtilAfter <= 95);
    assert.ok(top.impactSummary.includes("→"));
    assert.ok(plan.projectedOverloadedCellsAfter < plan.currentOverloadedCells);
  });

  it("reports healthy summary when no members are overloaded", () => {
    const matrix = calculateWeeklyCapacity({
      members: SAMPLE_MEMBERS,
      items: [SAMPLE_ITEMS[3], SAMPLE_ITEMS[7]],
      ptoEntries: [],
      startDate: START_DATE,
      weekCount: 2,
    });
    const plan = buildSmartRebalancePlan({ matrix });
    assert.equal(plan.proposals.length, 0);
    assert.equal(plan.currentOverloadedCells, 0);
    assert.ok(plan.healthScore >= 80);
    assert.match(plan.summary, /balanced/i);
  });
});

describe("assistant — Natural-Language Capacity Q&A", () => {
  it("answers 'Who can absorb 12h of work next week?' with qualified teammates", () => {
    const res = answerCapacityQuery({
      prompt: "Who can absorb 12h of work next week?",
      members: SAMPLE_MEMBERS,
      items: SAMPLE_ITEMS,
      startDate: START_DATE,
      weekCount: 4,
    });
    assert.equal(res.intent, "absorb_capacity");
    assert.equal(res.metrics.requestedHours, 12);
    assert.equal(res.metrics.weekKey, "2026-W03");
    assert.ok(res.metrics.qualifiedCount >= 2);
    assert.ok(res.candidates.some((c) => c.memberName === "Lucas Mendes" && c.canAbsorbCleanly));
    assert.match(res.answer, /absorb 12h/i);
  });

  it("answers 'Show overloaded people this sprint' with excess hours and proposals", () => {
    const res = answerCapacityQuery({
      prompt: "Show overloaded people this sprint",
      members: SAMPLE_MEMBERS,
      items: SAMPLE_ITEMS,
      startDate: START_DATE,
      weekCount: 4,
    });
    assert.equal(res.intent, "overloaded_report");
    assert.ok(res.metrics.overloadedSlots >= 1);
    assert.ok(res.metrics.totalOverloadHours >= 8);
    assert.ok(res.proposals.length >= 1);
    assert.match(res.answer, /Ana Silva/);
  });

  it("simulates 'Simulate 1 day PTO for Ana' in next week and detects new overload", () => {
    const res = answerCapacityQuery({
      prompt: "Simulate 1 day PTO for Ana next week",
      members: SAMPLE_MEMBERS,
      items: SAMPLE_ITEMS,
      startDate: START_DATE,
      weekCount: 4,
    });
    assert.equal(res.intent, "simulate_pto");
    assert.equal(res.simulation.memberId, "m1");
    assert.equal(res.simulation.weekKey, "2026-W03");
    assert.equal(res.simulation.ptoHours, 8);
    assert.equal(res.simulation.before.availableHours, 40);
    assert.equal(res.simulation.after.availableHours, 32);
    assert.equal(res.simulation.before.utilizationPct, 80);
    assert.equal(res.simulation.after.utilizationPct, 100);
    assert.equal(res.metrics.createsOverload, true);
    assert.match(res.answer, /NEW OVERLOAD/i);
  });

  it("handles underutilized queries cleanly", () => {
    const res = answerCapacityQuery({
      prompt: "Who is underutilized below 65%?",
      members: SAMPLE_MEMBERS,
      items: SAMPLE_ITEMS,
      startDate: START_DATE,
      weekCount: 2,
    });
    assert.equal(res.intent, "underutilized_report");
    assert.ok(res.metrics.underutilizedSlots >= 1);
    assert.ok(res.highlights.length >= 1);
  });
});

describe("assistant — monday Sidekick Skill", () => {
  it("returns structured Sidekick-compatible payload with cards and suggestedActions", () => {
    const res = handleSidekickSkill({
      action: "rebalance",
      members: SAMPLE_MEMBERS,
      items: SAMPLE_ITEMS,
      startDate: START_DATE,
      weekCount: 4,
      boardName: "Q1 Product Delivery",
    });
    assert.equal(res.skill, "clearcapacity.ai_capacity_advisor");
    assert.equal(res.status, "ok");
    assert.equal(res.provider, "deterministic-zero-egress");
    assert.ok(Array.isArray(res.cards) && res.cards.length >= 2);
    assert.ok(Array.isArray(res.suggestedActions) && res.suggestedActions.length >= 1);
    assert.equal(res.suggestedActions[0].type, "reassign_item");
    assert.ok(res.markdown.includes("Q1 Product Delivery"));
  });

  it("supports health_check action via Sidekick", () => {
    const res = handleSidekickSkill({
      action: "health_check",
      members: SAMPLE_MEMBERS,
      items: SAMPLE_ITEMS,
      startDate: START_DATE,
      weekCount: 4,
      boardName: "Q1 Product Delivery",
    });
    assert.equal(res.action, "health_check");
    assert.match(res.summary, /health score/i);
  });
});

describe("assistant — HTTP routes (/api/assistant/*)", () => {
  const SECRET = "test-client-secret-123";
  const token = jwt.sign(
    { accountId: "acc-1", userId: "u-1", shortLivedToken: "slt-1", subscription: { plan_id: "pro" } },
    SECRET
  );

  const mockMondayApi = {
    async getBoardWorkload(_token, boardId) {
      return {
        id: String(boardId),
        name: "Q1 Delivery Board",
        columns: [],
        members: SAMPLE_MEMBERS,
        items: SAMPLE_ITEMS,
      };
    },
  };

  async function withServer(fn) {
    const { app } = createApp({
      config: { clientSecret: SECRET, signingSecret: SECRET, allowDemoMode: true, enforceSubscription: false },
      mondayApi: mockMondayApi,
    });
    const server = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      await fn(baseUrl);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  it("rejects unauthenticated requests with 401", async () => {
    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/assistant/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId: "999", prompt: "Show overloaded people" }),
      });
      assert.equal(res.status, 401);
    });
  });

  it("serves /api/assistant/query, /api/assistant/rebalance, and /api/assistant/sidekick with live boardId", async () => {
    await withServer(async (baseUrl) => {
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      };

      const qRes = await fetch(`${baseUrl}/api/assistant/query`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          boardId: "555",
          startDate: START_DATE,
          prompt: "Who can absorb 12h of work next week?",
        }),
      });
      assert.equal(qRes.status, 200);
      const qData = await qRes.json();
      assert.equal(qData.intent, "absorb_capacity");
      assert.equal(qData.boardName, "Q1 Delivery Board");

      const rRes = await fetch(`${baseUrl}/api/assistant/rebalance`, {
        method: "POST",
        headers,
        body: JSON.stringify({ boardId: "555", startDate: START_DATE }),
      });
      assert.equal(rRes.status, 200);
      const rData = await rRes.json();
      assert.ok(rData.proposals.length >= 1);

      const sRes = await fetch(`${baseUrl}/api/assistant/sidekick`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          boardId: "555",
          startDate: START_DATE,
          prompt: "Simulate 1 day PTO for Ana",
        }),
      });
      assert.equal(sRes.status, 200);
      const sData = await sRes.json();
      assert.equal(sData.skill, "clearcapacity.ai_capacity_advisor");
      assert.equal(sData.status, "ok");
      assert.ok(sData.cards.length >= 1);
    });
  });

  it("returns 400 when prompt is missing on /api/assistant/query", async () => {
    await withServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/assistant/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ boardId: "555" }),
      });
      assert.equal(res.status, 400);
    });
  });
});
