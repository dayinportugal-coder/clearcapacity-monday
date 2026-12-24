import {
  calculateWeeklyCapacity,
  round2,
  addUtcDays,
  parseUtcDate,
  formatUtcDate,
} from "./capacityEngine.js";

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function buildMatrixFromContext({ matrix, members, items, ptoEntries, startDate, weekCount = 4, doneStatuses }) {
  if (matrix && Array.isArray(matrix.rows) && Array.isArray(matrix.weeks)) {
    return matrix;
  }
  return calculateWeeklyCapacity({
    members: members || [],
    items: items || [],
    ptoEntries: ptoEntries || [],
    startDate: startDate || new Date().toISOString().slice(0, 10),
    weekCount,
    doneStatuses,
  });
}

function computeHealthScore(matrix) {
  const totalCells = Math.max(1, (matrix.rows?.length || 0) * (matrix.weeks?.length || 0));
  const overloaded = matrix.summary?.overloadedCells || 0;
  const balanced = matrix.summary?.balancedCells || 0;
  const avg = matrix.summary?.avgUtilizationPct || 0;

  let score = 100;
  score -= Math.round((overloaded / totalCells) * 140);
  if (avg > 95) score -= 18;
  else if (avg < 45) score -= 10;
  score += Math.min(10, Math.round((balanced / totalCells) * 15));
  return Math.max(0, Math.min(100, score));
}

export function buildSmartRebalancePlan({
  matrix,
  overloadThreshold = 100,
  underutilizedThreshold = 65,
  maxProposals = 12,
} = {}) {
  const m = buildMatrixFromContext({ matrix });
  const weekLabelByKey = new Map(m.weeks.map((w) => [w.key, w.label]));

  const overloadedMembers = [];
  const underutilizedMembers = [];

  for (const row of m.rows) {
    for (const wk of m.weeks) {
      const cell = row.cells[wk.key];
      if (!cell) continue;
      const isOver =
        cell.utilizationPct === null
          ? cell.assignedHours > 0
          : cell.utilizationPct > overloadThreshold;
      const isNearOver =
        !isOver &&
        cell.utilizationPct !== null &&
        cell.utilizationPct > 95;

      if (isOver || isNearOver) {
        overloadedMembers.push({
          memberId: row.memberId,
          memberName: row.name,
          role: row.role,
          weekKey: wk.key,
          weekLabel: wk.label,
          assignedHours: cell.assignedHours,
          availableHours: cell.availableHours,
          overloadHours: cell.overloadHours,
          utilizationPct: cell.utilizationPct,
          severity: isOver ? "over_100" : "near_limit",
          itemsCount: cell.items.length,
        });
      } else if (
        cell.availableHours > 0 &&
        cell.utilizationPct !== null &&
        cell.utilizationPct < underutilizedThreshold
      ) {
        underutilizedMembers.push({
          memberId: row.memberId,
          memberName: row.name,
          role: row.role,
          weekKey: wk.key,
          weekLabel: wk.label,
          assignedHours: cell.assignedHours,
          availableHours: cell.availableHours,
          spareHours: cell.spareHours,
          utilizationPct: cell.utilizationPct,
        });
      }
    }
  }

  overloadedMembers.sort(
    (a, b) =>
      (b.utilizationPct ?? 999) - (a.utilizationPct ?? 999) ||
      b.overloadHours - a.overloadHours
  );
  underutilizedMembers.sort(
    (a, b) =>
      (a.utilizationPct ?? 0) - (b.utilizationPct ?? 0) ||
      b.spareHours - a.spareHours
  );

  const proposals = [];
  const seenItemWeek = new Set();

  for (const fromRow of m.rows) {
    for (const wk of m.weeks) {
      const fromCell = fromRow.cells[wk.key];
      if (!fromCell) continue;
      const qualifiesOverload =
        fromCell.utilizationPct === null
          ? fromCell.assignedHours > 0
          : fromCell.utilizationPct > overloadThreshold || fromCell.status === "overloaded";
      if (!qualifiesOverload) continue;

      const movableItems = fromCell.items.filter((it) => !it.locked && it.hoursInWeek > 0);
      for (const item of movableItems) {
        const dedupeKey = `${wk.key}::${item.itemId}`;
        if (seenItemWeek.has(dedupeKey)) continue;

        let best = null;
        for (const toRow of m.rows) {
          if (toRow.memberId === fromRow.memberId) continue;
          const toCell = toRow.cells[wk.key];
          if (!toCell || toCell.availableHours <= 0) continue;

          const toAssignedAfter = round2(toCell.assignedHours + item.hoursInWeek);
          const toUtilAfter = Math.round((toAssignedAfter / toCell.availableHours) * 100);
          if (toUtilAfter > 95) continue;

          const roleMatch =
            normalizeText(fromRow.role) === normalizeText(toRow.role);
          const targetWasUnderutilized =
            toCell.utilizationPct !== null && toCell.utilizationPct < underutilizedThreshold;
          const sourceWasOver100 =
            fromCell.utilizationPct === null || fromCell.utilizationPct > overloadThreshold;

          const fromAssignedAfter = Math.max(0, round2(fromCell.assignedHours - item.hoursInWeek));
          const fromUtilAfter =
            fromCell.availableHours > 0
              ? Math.round((fromAssignedAfter / fromCell.availableHours) * 100)
              : fromAssignedAfter > 0
                ? null
                : 0;

          let score = 0;
          if (sourceWasOver100) score += 25;
          if (roleMatch) score += 45;
          if (targetWasUnderutilized) score += 25;
          if (toUtilAfter <= 85) score += 15;
          else score += 5;
          if (fromUtilAfter !== null && fromUtilAfter <= 95) score += 20;
          score += Math.min(15, Math.round((toCell.spareHours / Math.max(1, toCell.availableHours)) * 15));

          const fromBeforeLabel = fromCell.utilizationPct === null ? "∞%" : `${fromCell.utilizationPct}%`;
          const fromAfterLabel = fromUtilAfter === null ? "∞%" : `${fromUtilAfter}%`;
          const toBeforeLabel = `${toCell.utilizationPct ?? 0}%`;
          const toAfterLabel = `${toUtilAfter}%`;

          if (!best || score > best.score) {
            best = {
              id: `ai-rebal-${wk.key}-${item.itemId}-${toRow.memberId}`,
              weekKey: wk.key,
              weekLabel: weekLabelByKey.get(wk.key) || wk.key,
              itemId: item.itemId,
              itemName: item.itemName,
              hoursInWeek: item.hoursInWeek,
              fromMemberId: fromRow.memberId,
              fromMemberName: fromRow.name,
              fromRole: fromRow.role,
              fromUtilBefore: fromCell.utilizationPct,
              fromUtilAfter,
              fromDeltaPct:
                fromCell.utilizationPct !== null && fromUtilAfter !== null
                  ? fromUtilAfter - fromCell.utilizationPct
                  : null,
              toMemberId: toRow.memberId,
              toMemberName: toRow.name,
              toRole: toRow.role,
              toUtilBefore: toCell.utilizationPct,
              toUtilAfter,
              toDeltaPct:
                toCell.utilizationPct !== null
                  ? toUtilAfter - toCell.utilizationPct
                  : toUtilAfter,
              roleMatch,
              targetWasUnderutilized,
              score,
              impactSummary: `${fromRow.name}: ${fromBeforeLabel} → ${fromAfterLabel} | ${toRow.name}: ${toBeforeLabel} → ${toAfterLabel}`,
              reason: roleMatch
                ? `Same role (${toRow.role}) with ${toCell.spareHours}h spare capacity (${toBeforeLabel}) in ${wk.key}.`
                : `Cross-functional support (${toRow.role}) with ${toCell.spareHours}h spare capacity (${toBeforeLabel}) in ${wk.key}.`,
            };
          }
        }

        if (best) {
          seenItemWeek.add(dedupeKey);
          proposals.push(best);
        }
      }
    }
  }

  proposals.sort((a, b) => b.score - a.score || b.hoursInWeek - a.hoursInWeek);
  const topProposals = proposals.slice(0, maxProposals);

  // Estimate how many overloaded cells would resolve if top non-conflicting proposals are applied
  const resolvedKeys = new Set();
  for (const p of topProposals) {
    if (p.fromUtilAfter !== null && p.fromUtilAfter <= 95) {
      resolvedKeys.add(`${p.fromMemberId}::${p.weekKey}`);
    }
  }
  const currentOverloadedCells = m.summary?.overloadedCells || 0;
  const projectedOverloadedCellsAfter = Math.max(0, currentOverloadedCells - resolvedKeys.size);
  const healthScore = computeHealthScore(m);

  const summary =
    topProposals.length > 0
      ? `Found ${overloadedMembers.length} overloaded member-week(s) and ${underutilizedMembers.length} underutilized slot(s) (< ${underutilizedThreshold}%). Generated ${topProposals.length} ranked reassignment proposal(s) reducing overloaded weeks from ${currentOverloadedCells} to ${projectedOverloadedCellsAfter}.`
      : overloadedMembers.length > 0
        ? `Detected ${overloadedMembers.length} overloaded member-week(s), but no teammate has enough spare capacity in the same week without exceeding 95% utilization.`
        : `Team workload is balanced across all ${m.weeks.length} weeks (health score ${healthScore}/100). No reassignments needed.`;

  return {
    thresholds: { overloadThreshold, underutilizedThreshold },
    healthScore,
    currentOverloadedCells,
    projectedOverloadedCellsAfter,
    overloadedMembers,
    underutilizedMembers,
    proposals: topProposals,
    summary,
  };
}

function detectTargetWeek(promptNorm, weeks) {
  if (!Array.isArray(weeks) || weeks.length === 0) return null;

  const isoMatch = /\bw(\d{1,2})\b/.exec(promptNorm);
  if (isoMatch) {
    const targetNum = String(Number(isoMatch[1])).padStart(2, "0");
    const found = weeks.find((w) => w.key.endsWith(`-W${targetNum}`));
    if (found) return found;
  }

  const ordMatch = /\bweek\s*(\d)\b/.exec(promptNorm);
  if (ordMatch) {
    const idx = Number(ordMatch[1]) - 1;
    if (idx >= 0 && idx < weeks.length) return weeks[idx];
  }

  if (promptNorm.includes("next week") && weeks.length >= 2) {
    return weeks[1];
  }
  if (promptNorm.includes("this week") || promptNorm.includes("current week")) {
    return weeks[0];
  }
  return null;
}

function extractHoursFromPrompt(promptNorm, defaultHours = 8) {
  const hrsMatch = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/.exec(promptNorm);
  if (hrsMatch) return Math.max(1, Number(hrsMatch[1]));

  if (/\bhalf\s+day\b/.test(promptNorm)) return 4;

  const dayMatch = /(\d+(?:\.\d+)?)\s*(?:d|day|days)\b/.exec(promptNorm);
  if (dayMatch) return Math.max(1, round2(Number(dayMatch[1]) * 8));

  return defaultHours;
}

function findMentionedMember(promptNorm, rows) {
  if (!Array.isArray(rows)) return null;
  // Exact full name match first
  for (const row of rows) {
    const full = normalizeText(row.name);
    if (full && promptNorm.includes(full)) return row;
  }
  // First name match
  for (const row of rows) {
    const first = normalizeText(row.name).split(/\s+/)[0];
    if (first && first.length >= 2) {
      const re = new RegExp(`\\b${first.replace(/[.*+?^$()|[\]\\]/g, "\\$&")}\\b`);
      if (re.test(promptNorm)) return row;
    }
  }
  return null;
}

export function answerCapacityQuery({
  prompt = "",
  matrix,
  members = [],
  items = [],
  ptoEntries = [],
  startDate,
  weekCount = 4,
  doneStatuses,
} = {}) {
  const rawPrompt = String(prompt || "").trim();
  const promptNorm = normalizeText(rawPrompt);
  const m = buildMatrixFromContext({
    matrix,
    members,
    items,
    ptoEntries,
    startDate,
    weekCount,
    doneStatuses,
  });

  const effectiveStartDate = startDate || m.weeks[0]?.startDate || new Date().toISOString().slice(0, 10);
  const effectiveWeekCount = m.weeks.length || weekCount;
  const generatedAt = new Date().toISOString();

  // 1. PTO Simulation intent
  if (
    /\b(simulate|what if|pto|day off|days off|vacation|leave|holiday|sick)\b/.test(promptNorm)
  ) {
    const member = findMentionedMember(promptNorm, m.rows) || m.rows[0] || null;
    if (!member) {
      return {
        intent: "simulate_pto",
        prompt: rawPrompt,
        answer: "No team members are available on this board to simulate PTO.",
        highlights: [],
        metrics: { healthScore: computeHealthScore(m) },
        proposals: [],
        simulation: null,
        suggestedFollowUps: ["Show overloaded people this sprint"],
        generatedAt,
      };
    }

    const ptoHours = extractHoursFromPrompt(promptNorm, 8);
    const targetWeek = detectTargetWeek(promptNorm, m.weeks) || m.weeks[0];
    const beforeCell = member.cells[targetWeek.key];

    const syntheticPtoDate = targetWeek.startDate;
    let simMatrix;
    if (Array.isArray(items) && items.length > 0 && Array.isArray(members) && members.length > 0) {
      simMatrix = calculateWeeklyCapacity({
        members,
        items,
        ptoEntries: [
          ...(ptoEntries || []),
          {
            id: "sim-pto",
            memberId: member.memberId,
            date: syntheticPtoDate,
            weekKey: targetWeek.key,
            hours: ptoHours,
            reason: "Simulated PTO",
          },
        ],
        startDate: effectiveStartDate,
        weekCount: effectiveWeekCount,
        doneStatuses,
      });
    } else {
      // Pure matrix-level simulation when raw items are not passed
      simMatrix = structuredClone(m);
      const simRow = simMatrix.rows.find((r) => r.memberId === member.memberId);
      if (simRow && simRow.cells[targetWeek.key]) {
        const sc = simRow.cells[targetWeek.key];
        sc.ptoHours = round2(sc.ptoHours + ptoHours);
        sc.availableHours = Math.max(0, round2(sc.baseHours - sc.ptoHours));
        sc.spareHours = Math.max(0, round2(sc.availableHours - sc.assignedHours));
        sc.overloadHours = Math.max(0, round2(sc.assignedHours - sc.availableHours));
        if (sc.availableHours === 0) {
          sc.utilizationPct = sc.assignedHours > 0 ? null : 0;
          sc.status = sc.assignedHours > 0 ? "overloaded" : "available";
        } else {
          sc.utilizationPct = Math.round((sc.assignedHours / sc.availableHours) * 100);
          sc.status = sc.utilizationPct > 95 ? "overloaded" : sc.utilizationPct >= 70 ? "balanced" : "available";
        }
      }
    }

    const afterRow = simMatrix.rows.find((r) => r.memberId === member.memberId);
    const afterCell = afterRow?.cells[targetWeek.key];
    const simPlan = buildSmartRebalancePlan({ matrix: simMatrix, maxProposals: 5 });
    const memberProposals = simPlan.proposals.filter(
      (p) => p.fromMemberId === member.memberId && p.weekKey === targetWeek.key
    );

    const beforePct = beforeCell.utilizationPct === null ? "∞%" : `${beforeCell.utilizationPct}%`;
    const afterPct = afterCell.utilizationPct === null ? "∞%" : `${afterCell.utilizationPct}%`;
    const createsOverload = afterCell.status === "overloaded" && beforeCell.status !== "overloaded";

    const answer = createsOverload
      ? `Simulating ${ptoHours}h PTO for ${member.name} in ${targetWeek.label} drops available capacity from ${beforeCell.availableHours}h to ${afterCell.availableHours}h and pushes utilization from ${beforePct} to ${afterPct} (NEW OVERLOAD). ${memberProposals.length > 0 ? `${memberProposals.length} rebalance option(s) ready below.` : "Consider shifting tasks to the next sprint."}`
      : `Simulating ${ptoHours}h PTO for ${member.name} in ${targetWeek.label} changes available capacity from ${beforeCell.availableHours}h to ${afterCell.availableHours}h (utilization ${beforePct} → ${afterPct}, status: ${afterCell.status}).`;

    return {
      intent: "simulate_pto",
      prompt: rawPrompt,
      answer,
      highlights: [
        `Member: ${member.name} (${member.role})`,
        `Week: ${targetWeek.label}`,
        `Available hours: ${beforeCell.availableHours}h → ${afterCell.availableHours}h (-${ptoHours}h simulated PTO)`,
        `Utilization: ${beforePct} → ${afterPct} (${afterCell.status})`,
      ],
      metrics: {
        ptoHours,
        availableBefore: beforeCell.availableHours,
        availableAfter: afterCell.availableHours,
        utilizationBefore: beforeCell.utilizationPct,
        utilizationAfter: afterCell.utilizationPct,
        createsOverload,
      },
      simulation: {
        memberId: member.memberId,
        memberName: member.name,
        weekKey: targetWeek.key,
        weekLabel: targetWeek.label,
        ptoHours,
        before: {
          availableHours: beforeCell.availableHours,
          assignedHours: beforeCell.assignedHours,
          utilizationPct: beforeCell.utilizationPct,
          status: beforeCell.status,
        },
        after: {
          availableHours: afterCell.availableHours,
          assignedHours: afterCell.assignedHours,
          utilizationPct: afterCell.utilizationPct,
          status: afterCell.status,
        },
      },
      proposals: memberProposals.length > 0 ? memberProposals : simPlan.proposals.slice(0, 3),
      suggestedFollowUps: [
        `Who can absorb ${ptoHours}h of work in ${targetWeek.key.split("-")[1]}?`,
        "Show overloaded people this sprint",
        "Build smart rebalance plan",
      ],
      generatedAt,
    };
  }

  // 2. Who can absorb X hours intent
  if (
    /\b(absorb|take on|free|spare|available|room|bandwidth|capacity for|who can)\b/.test(promptNorm)
  ) {
    const requestedHours = extractHoursFromPrompt(promptNorm, 8);
    const targetWeek = detectTargetWeek(promptNorm, m.weeks) || m.weeks[1] || m.weeks[0];

    const candidates = [];
    for (const row of m.rows) {
      const cell = row.cells[targetWeek.key];
      if (!cell || cell.availableHours <= 0) continue;
      const projectedAssigned = round2(cell.assignedHours + requestedHours);
      const projectedUtilPct = Math.round((projectedAssigned / cell.availableHours) * 100);
      const canAbsorbCleanly = projectedUtilPct <= 95;
      if (cell.spareHours > 0) {
        candidates.push({
          memberId: row.memberId,
          memberName: row.name,
          role: row.role,
          weekKey: targetWeek.key,
          weekLabel: targetWeek.label,
          spareHours: cell.spareHours,
          currentUtilPct: cell.utilizationPct,
          projectedUtilPct,
          canAbsorbCleanly,
        });
      }
    }

    candidates.sort(
      (a, b) =>
        Number(b.canAbsorbCleanly) - Number(a.canAbsorbCleanly) ||
        b.spareHours - a.spareHours ||
        (a.projectedUtilPct ?? 999) - (b.projectedUtilPct ?? 999)
    );

    const qualified = candidates.filter((c) => c.canAbsorbCleanly);
    const answer =
      qualified.length > 0
        ? `${qualified.length} team member(s) can absorb ${requestedHours}h in ${targetWeek.label} without exceeding 95% utilization. Best fit: ${qualified[0].memberName} (${qualified[0].role}, ${qualified[0].spareHours}h spare, ${qualified[0].currentUtilPct}% → ${qualified[0].projectedUtilPct}%).`
        : candidates.length > 0
          ? `No single teammate can absorb all ${requestedHours}h in ${targetWeek.label} cleanly under 95%. Highest spare capacity: ${candidates[0].memberName} (${candidates[0].spareHours}h spare). Consider splitting across 2 teammates.`
          : `No spare capacity available in ${targetWeek.label}.`;

    return {
      intent: "absorb_capacity",
      prompt: rawPrompt,
      answer,
      highlights: (qualified.length > 0 ? qualified : candidates).slice(0, 4).map(
        (c) =>
          `${c.memberName} (${c.role}) — ${c.spareHours}h spare · ${c.currentUtilPct}% → ${c.projectedUtilPct}% if assigned +${requestedHours}h`
      ),
      metrics: {
        requestedHours,
        weekKey: targetWeek.key,
        qualifiedCount: qualified.length,
        totalTeamSpareHours: round2(candidates.reduce((sum, c) => sum + c.spareHours, 0)),
      },
      candidates: qualified.length > 0 ? qualified : candidates,
      proposals: [],
      simulation: null,
      suggestedFollowUps: [
        "Show overloaded people this sprint",
        "Build smart rebalance plan",
        `Simulate 1 day PTO for ${m.rows[0]?.name.split(" ")[0] || "Ana"}`,
      ],
      generatedAt,
    };
  }

  // 3. Overloaded / Bottlenecks intent
  if (/\b(overload|overloaded|burnout|bottleneck|overbooked|at risk|over 100|spike)\b/.test(promptNorm)) {
    const plan = buildSmartRebalancePlan({ matrix: m, maxProposals: 8 });
    const targetWeek = detectTargetWeek(promptNorm, m.weeks);
    const filteredOverloaded = targetWeek
      ? plan.overloadedMembers.filter((o) => o.weekKey === targetWeek.key)
      : plan.overloadedMembers;
    const filteredProposals = targetWeek
      ? plan.proposals.filter((p) => p.weekKey === targetWeek.key)
      : plan.proposals;

    const totalOverloadHours = round2(
      filteredOverloaded.reduce((sum, o) => sum + (o.overloadHours || 0), 0)
    );

    const answer =
      filteredOverloaded.length > 0
        ? `Detected ${filteredOverloaded.length} overloaded slot(s) (${totalOverloadHours}h total excess) ${targetWeek ? `in ${targetWeek.label}` : `across ${m.weeks.length} weeks`}. Most impacted: ${filteredOverloaded[0].memberName} at ${filteredOverloaded[0].utilizationPct === null ? "∞%" : `${filteredOverloaded[0].utilizationPct}%`} in ${filteredOverloaded[0].weekKey}. ${filteredProposals.length} rebalance proposal(s) ready.`
        : `Zero overloaded teammates detected ${targetWeek ? `in ${targetWeek.label}` : `across all ${m.weeks.length} weeks`}. Team health score is ${plan.healthScore}/100.`;

    return {
      intent: "overloaded_report",
      prompt: rawPrompt,
      answer,
      highlights: filteredOverloaded.slice(0, 5).map(
        (o) =>
          `${o.memberName} (${o.role}) — ${o.weekKey}: ${o.assignedHours}h / ${o.availableHours}h (${o.utilizationPct === null ? "∞%" : `${o.utilizationPct}%`})`
      ),
      metrics: {
        overloadedSlots: filteredOverloaded.length,
        totalOverloadHours,
        healthScore: plan.healthScore,
        proposalsCount: filteredProposals.length,
      },
      proposals: filteredProposals,
      simulation: null,
      suggestedFollowUps: [
        "Who can absorb 12h of work next week?",
        "Build smart rebalance plan",
        `Simulate 1 day PTO for ${filteredOverloaded[0]?.memberName.split(" ")[0] || m.rows[0]?.name.split(" ")[0] || "Ana"}`,
      ],
      generatedAt,
    };
  }

  // 4. Default / Rebalance / Overview intent
  const plan = buildSmartRebalancePlan({ matrix: m, maxProposals: 8 });
  const isUnderutilizedQuery = /\b(underutil\w*|bench|idle|low util\w*|under 65|below 65)\b/.test(promptNorm);

  const highlights = isUnderutilizedQuery
    ? plan.underutilizedMembers.slice(0, 5).map(
        (u) => `${u.memberName} (${u.role}) — ${u.weekKey}: ${u.utilizationPct}% (${u.spareHours}h spare)`
      )
    : plan.proposals.slice(0, 4).map(
        (p) => `Move "${p.itemName}" (${p.hoursInWeek}h, ${p.weekKey}): ${p.impactSummary}`
      );

  const answer = isUnderutilizedQuery
    ? plan.underutilizedMembers.length > 0
      ? `Found ${plan.underutilizedMembers.length} underutilized member-week(s) below 65% capacity. Most available: ${plan.underutilizedMembers[0].memberName} (${plan.underutilizedMembers[0].utilizationPct}%, ${plan.underutilizedMembers[0].spareHours}h spare in ${plan.underutilizedMembers[0].weekKey}).`
      : "No team members are currently underutilized (<65%) across the planned weeks."
    : plan.summary;

  return {
    intent: isUnderutilizedQuery ? "underutilized_report" : "rebalance_plan",
    prompt: rawPrompt || "Smart workload rebalance plan",
    answer,
    highlights,
    metrics: {
      healthScore: plan.healthScore,
      avgUtilizationPct: m.summary?.avgUtilizationPct || 0,
      overloadedCells: plan.currentOverloadedCells,
      projectedOverloadedCellsAfter: plan.projectedOverloadedCellsAfter,
      underutilizedSlots: plan.underutilizedMembers.length,
      proposalsCount: plan.proposals.length,
    },
    proposals: plan.proposals,
    simulation: null,
    suggestedFollowUps: [
      "Who can absorb 12h of work next week?",
      "Show overloaded people this sprint",
      `Simulate 1 day PTO for ${m.rows[0]?.name.split(" ")[0] || "Ana"}`,
    ],
    generatedAt,
  };
}

export function handleSidekickSkill({
  action = "",
  prompt = "",
  input = {},
  matrix,
  members = [],
  items = [],
  ptoEntries = [],
  startDate,
  weekCount = 4,
  doneStatuses,
  boardName = "Board",
} = {}) {
  const m = buildMatrixFromContext({
    matrix,
    members,
    items,
    ptoEntries,
    startDate,
    weekCount,
    doneStatuses,
  });

  const normalizedAction = normalizeText(action || input.action || "");
  const effectivePrompt = String(prompt || input.prompt || "").trim();

  let result;
  let resolvedAction = normalizedAction || "query";

  if (resolvedAction === "rebalance" || (!effectivePrompt && resolvedAction !== "health_check")) {
    resolvedAction = "rebalance";
    const plan = buildSmartRebalancePlan({ matrix: m, maxProposals: 6 });
    result = {
      intent: "rebalance_plan",
      answer: plan.summary,
      highlights: plan.proposals.slice(0, 4).map((p) => `${p.itemName} (${p.hoursInWeek}h): ${p.impactSummary}`),
      metrics: {
        healthScore: plan.healthScore,
        overloadedCells: plan.currentOverloadedCells,
        projectedOverloadedCellsAfter: plan.projectedOverloadedCellsAfter,
        proposalsCount: plan.proposals.length,
      },
      proposals: plan.proposals,
      simulation: null,
    };
  } else if (resolvedAction === "health_check") {
    const plan = buildSmartRebalancePlan({ matrix: m, maxProposals: 5 });
    result = {
      intent: "health_check",
      answer: `${boardName} capacity health score: ${plan.healthScore}/100. Avg utilization ${m.summary.avgUtilizationPct}%, ${plan.currentOverloadedCells} overloaded week(s), ${plan.underutilizedMembers.length} underutilized slot(s).`,
      highlights: [
        `Members tracked: ${m.summary.totalMembers}`,
        `Average utilization: ${m.summary.avgUtilizationPct}%`,
        `Overloaded weeks: ${m.summary.overloadedCells}`,
        `Underutilized slots (<65%): ${plan.underutilizedMembers.length}`,
      ],
      metrics: {
        healthScore: plan.healthScore,
        avgUtilizationPct: m.summary.avgUtilizationPct,
        overloadedCells: m.summary.overloadedCells,
        underutilizedSlots: plan.underutilizedMembers.length,
      },
      proposals: plan.proposals,
      simulation: null,
    };
  } else {
    result = answerCapacityQuery({
      prompt: effectivePrompt,
      matrix: m,
      members,
      items,
      ptoEntries,
      startDate,
      weekCount,
      doneStatuses,
    });
    resolvedAction = result.intent;
  }

  const suggestedActions = (result.proposals || []).slice(0, 4).map((p) => ({
    type: "reassign_item",
    label: `Move "${p.itemName}" to ${p.toMemberName} (${p.fromUtilBefore ?? "∞"}% → ${p.fromUtilAfter ?? "∞"}%)`,
    payload: {
      itemId: p.itemId,
      toMemberId: p.toMemberId,
      weekKey: p.weekKey,
    },
  }));

  const cards = [
    {
      type: "summary",
      title: `ClearCapacity AI — ${boardName}`,
      body: result.answer,
      metrics: result.metrics,
    },
    ...(result.proposals || []).slice(0, 4).map((p) => ({
      type: "rebalance_proposal",
      title: `${p.itemName} (${p.hoursInWeek}h in ${p.weekKey})`,
      subtitle: `${p.fromMemberName} → ${p.toMemberName}`,
      body: `${p.impactSummary}. ${p.reason}`,
      actionPayload: { itemId: p.itemId, toMemberId: p.toMemberId },
    })),
  ];

  const markdownLines = [
    `### ClearCapacity AI Advisor — ${boardName}`,
    result.answer,
    "",
    ...(result.highlights || []).map((h) => `- ${h}`),
  ];

  return {
    skill: "clearcapacity.ai_capacity_advisor",
    version: "1.0",
    provider: "deterministic-zero-egress",
    status: "ok",
    action: resolvedAction,
    boardName,
    title: `ClearCapacity AI — ${boardName}`,
    summary: result.answer,
    markdown: markdownLines.join("\n"),
    cards,
    suggestedActions,
    data: result,
  };
}
