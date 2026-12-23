import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateWeeklyCapacity,
  classifyUtilization,
  distributeItemEffort,
  exportCapacityCsv,
  generateIsoWeeks,
  generateRebalanceSuggestions,
  getIsoWeekKey,
  listBusinessDays,
} from "../src/services/capacityEngine.js";

describe("capacityEngine — date & distribution", () => {
  it("excludes weekends when listing business days across multiple weeks", () => {
    // 2027-01-04 (Mon) to 2027-01-15 (Fri) = 10 business days (2 full weeks, excludes Jan 9-10)
    const days = listBusinessDays("2027-01-04", "2027-01-15");
    assert.equal(days.length, 10);
    for (const d of days) {
      const dow = d.getUTCDay();
      assert.ok(dow >= 1 && dow <= 5, "Only Mon-Fri allowed");
    }
  });

  it("distributes multi-week timeline effort proportionally across business days", () => {
    // 2027-01-07 (Thu) to 2027-01-13 (Wed):
    // W01: Thu Jan 7, Fri Jan 8 (2 business days)
    // W02: Mon Jan 11, Tue Jan 12, Wed Jan 13 (3 business days)
    // Total = 5 business days, 25h effort -> 5h/day -> 10h in W01, 15h in W02
    const dist = distributeItemEffort({
      id: "1",
      name: "API Migration",
      effortHours: 25,
      timelineFrom: "2027-01-07",
      timelineTo: "2027-01-13",
      status: "Working on it",
    });
    assert.equal(dist["2027-W01"], 10);
    assert.equal(dist["2027-W02"], 15);
  });

  it("allocates single-day due date effort into that ISO week", () => {
    const dist = distributeItemEffort({
      id: "2",
      name: "Security Review",
      effortHours: 12,
      dueDate: "2027-01-14",
      status: "Working on it",
    });
    assert.deepEqual(dist, { "2027-W02": 12 });
  });

  it("ignores completed or cancelled items", () => {
    const distDone = distributeItemEffort({
      id: "3",
      name: "Old Task",
      effortHours: 16,
      dueDate: "2027-01-06",
      status: "Done",
    });
    const distCancelled = distributeItemEffort({
      id: "4",
      name: "Dropped Task",
      effortHours: 8,
      dueDate: "2027-01-06",
      status: "Cancelled",
    });
    assert.deepEqual(distDone, {});
    assert.deepEqual(distCancelled, {});
  });

  it("falls back cleanly when a timeline covers only weekend days", () => {
    // 2027-01-09 (Sat) to 2027-01-10 (Sun) -> W01
    const dist = distributeItemEffort({
      id: "5",
      name: "Weekend Cutover",
      effortHours: 6,
      timelineFrom: "2027-01-09",
      timelineTo: "2027-01-10",
      status: "Working on it",
    });
    assert.equal(dist[getIsoWeekKey("2027-01-09")], 6);
  });
});

describe("capacityEngine — utilization, PTO & rebalance", () => {
  it("classifies utilization thresholds (<70% available, 70-95% balanced, >95% overloaded)", () => {
    assert.equal(classifyUtilization(20, 40).status, "available"); // 50%
    assert.equal(classifyUtilization(27, 40).status, "available"); // 68%
    assert.equal(classifyUtilization(28, 40).status, "balanced"); // 70%
    assert.equal(classifyUtilization(38, 40).status, "balanced"); // 95%
    assert.equal(classifyUtilization(39, 40).status, "overloaded"); // 98%
  });

  it("reduces weekly capacity for PTO and handles 0h full-week PTO edge cases", () => {
    const members = [
      { id: "m1", name: "Ana Silva", role: "Engineering", weeklyHours: 40 },
      { id: "m2", name: "Bruno Costa", role: "Engineering", weeklyHours: 40 },
    ];
    const ptoEntries = [
      // m1 takes 5 days (40h) PTO in W01 -> 0h available, has 8h assigned -> overloaded with null pct
      { id: "p1", memberId: "m1", date: "2027-01-05", hours: 40, reason: "Annual Leave" },
      // m2 takes 5 days (40h) PTO in W01 -> 0h available, 0h assigned -> available, isFullPto=true
      { id: "p2", memberId: "m2", date: "2027-01-06", hours: 40, reason: "Annual Leave" },
      // m1 takes 1 day (8h) PTO in W02 -> 32h available, 28h assigned -> 88% balanced
      { id: "p3", memberId: "m1", date: "2027-01-12", hours: 8, reason: "Holiday" },
    ];
    const items = [
      { id: "i1", name: "Urgent Hotfix", ownerId: "m1", effortHours: 8, dueDate: "2027-01-06", status: "Working on it" },
      { id: "i2", name: "Auth Refactor", ownerId: "m1", effortHours: 28, dueDate: "2027-01-14", status: "Working on it" },
    ];

    const matrix = calculateWeeklyCapacity({
      members,
      items,
      ptoEntries,
      startDate: "2027-01-04",
      weekCount: 2,
    });

    const m1W1 = matrix.rows[0].cells["2027-W01"];
    assert.equal(m1W1.availableHours, 0);
    assert.equal(m1W1.assignedHours, 8);
    assert.equal(m1W1.utilizationPct, null);
    assert.equal(m1W1.status, "overloaded");
    assert.equal(m1W1.isFullPto, true);

    const m2W1 = matrix.rows[1].cells["2027-W01"];
    assert.equal(m2W1.availableHours, 0);
    assert.equal(m2W1.assignedHours, 0);
    assert.equal(m2W1.utilizationPct, 0);
    assert.equal(m2W1.status, "available");
    assert.equal(m2W1.isFullPto, true);

    const m1W2 = matrix.rows[0].cells["2027-W02"];
    assert.equal(m1W2.availableHours, 32);
    assert.equal(m1W2.utilizationPct, 88);
    assert.equal(m1W2.status, "balanced");
  });

  it("ranks rebalance suggestions prioritizing same-role teammates with spare capacity", () => {
    const members = [
      { id: "eng1", name: "Carla", role: "Engineering", weeklyHours: 40 },
      { id: "eng2", name: "Diogo", role: "Engineering", weeklyHours: 40 },
      { id: "des1", name: "Eva", role: "Design", weeklyHours: 40 },
    ];
    const items = [
      { id: "t1", name: "Core Billing", ownerId: "eng1", effortHours: 32, dueDate: "2027-01-06", status: "Working on it", locked: true },
      { id: "t2", name: "Webhook Retries", ownerId: "eng1", effortHours: 16, dueDate: "2027-01-07", status: "Working on it" },
      { id: "t3", name: "Small Fix", ownerId: "eng2", effortHours: 8, dueDate: "2027-01-06", status: "Working on it" },
      // Eva (Design) has 0h assigned (more spare hours than Diogo), but Diogo matches Engineering role
    ];

    const matrix = calculateWeeklyCapacity({
      members,
      items,
      startDate: "2027-01-04",
      weekCount: 1,
    });
    const suggestions = generateRebalanceSuggestions(matrix);
    assert.equal(suggestions.length, 1);
    assert.equal(suggestions[0].itemId, "t2"); // t1 is locked
    assert.equal(suggestions[0].toMemberId, "eng2"); // role match beats cross-functional
    assert.equal(suggestions[0].roleMatch, true);
    assert.equal(suggestions[0].fromUtilBefore, 120);
    assert.equal(suggestions[0].fromUtilAfter, 80);
    assert.equal(suggestions[0].toUtilAfter, 60);
  });

  it("exports RFC 4180 CSV with formula-injection protection and proper quoting", () => {
    const members = [
      { id: "m1", name: '=CMD("calc"), "Admin"', role: "Ops, Lead", weeklyHours: 40 },
    ];
    const items = [
      { id: "t1", name: "Audit", ownerId: "m1", effortHours: 20, dueDate: "2027-01-06", status: "Working on it" },
    ];
    const matrix = calculateWeeklyCapacity({
      members,
      items,
      startDate: "2027-01-04",
      weekCount: 1,
    });
    const csv = exportCapacityCsv(matrix);
    const lines = csv.trim().split("\r\n");
    assert.equal(lines.length, 2);
    assert.ok(lines[0].includes("2027-W01 Utilization (%)"));
    // Formula prefix neutralized with leading single quote and inner quotes doubled
    assert.ok(lines[1].startsWith(`"'=CMD(""calc""), ""Admin""","Ops, Lead",40,20,40,50,available`));
  });

  it("generates consecutive ISO week labels cleanly", () => {
    const weeks = generateIsoWeeks("2027-01-06", 4);
    assert.equal(weeks.length, 4);
    assert.equal(weeks[0].key, "2027-W01");
    assert.equal(weeks[3].key, "2027-W04");
  });
});
