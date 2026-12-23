const DEFAULT_DONE_STATUSES = ["done", "completed", "cancelled", "canceled"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function parseUtcDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return d;
}

export function formatUtcDate(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addUtcDays(date, days) {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

export function isBusinessDay(date) {
  const dow = date.getUTCDay();
  return dow >= 1 && dow <= 5;
}

export function getIsoWeekKey(dateOrStr) {
  const date = typeof dateOrStr === "string" ? parseUtcDate(dateOrStr) : dateOrStr;
  if (!date) return null;
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((target - yearStart) / 86400000) + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function getMondayOfIsoWeek(dateOrStr) {
  const date = typeof dateOrStr === "string" ? parseUtcDate(dateOrStr) : dateOrStr;
  if (!date) return null;
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (dayNum - 1));
  return d;
}

export function generateIsoWeeks(startDateStr, count = 4) {
  const baseDate = parseUtcDate(startDateStr) || new Date();
  const monday = getMondayOfIsoWeek(baseDate);
  const weeks = [];

  for (let i = 0; i < count; i++) {
    const start = addUtcDays(monday, i * 7);
    const friday = addUtcDays(start, 4);
    const sunday = addUtcDays(start, 6);
    const key = getIsoWeekKey(start);
    const shortStart = `${MONTH_SHORT[start.getUTCMonth()]} ${start.getUTCDate()}`;
    const shortEnd = `${MONTH_SHORT[friday.getUTCMonth()]} ${friday.getUTCDate()}`;
    weeks.push({
      key,
      label: `${key.split("-")[1]} (${shortStart}–${shortEnd})`,
      shortRange: `${shortStart}–${shortEnd}`,
      startDate: formatUtcDate(start),
      endDate: formatUtcDate(sunday),
      workEndDate: formatUtcDate(friday),
    });
  }
  return weeks;
}

export function listBusinessDays(fromStr, toStr) {
  const start = parseUtcDate(fromStr);
  const end = parseUtcDate(toStr);
  if (!start || !end) return [];
  const [lo, hi] = start <= end ? [start, end] : [end, start];
  const days = [];
  for (let cur = new Date(lo.getTime()); cur <= hi; cur = addUtcDays(cur, 1)) {
    if (isBusinessDay(cur)) {
      days.push(new Date(cur.getTime()));
    }
  }
  return days;
}

export function classifyUtilization(assignedHours, availableHours) {
  const assigned = Math.max(0, Number(assignedHours) || 0);
  const available = Math.max(0, Number(availableHours) || 0);

  if (available === 0) {
    if (assigned > 0) {
      return { utilizationPct: null, status: "overloaded", isFullPto: true };
    }
    return { utilizationPct: 0, status: "available", isFullPto: true };
  }

  const pct = Math.round((assigned / available) * 100);
  if (pct > 95) {
    return { utilizationPct: pct, status: "overloaded", isFullPto: false };
  }
  if (pct >= 70) {
    return { utilizationPct: pct, status: "balanced", isFullPto: false };
  }
  return { utilizationPct: pct, status: "available", isFullPto: false };
}

export function distributeItemEffort(item, options = {}) {
  const doneSet = new Set(
    (options.doneStatuses || DEFAULT_DONE_STATUSES).map((s) => String(s).toLowerCase().trim())
  );
  const statusStr = String(item?.status || "").toLowerCase().trim();
  if (statusStr && doneSet.has(statusStr)) {
    return {};
  }

  const effort = Number(item?.effortHours);
  if (!Number.isFinite(effort) || effort <= 0) {
    return {};
  }

  const perWeek = {};

  if (item.timelineFrom && item.timelineTo) {
    const businessDays = listBusinessDays(item.timelineFrom, item.timelineTo);
    if (businessDays.length === 0) {
      const fallbackWeek = getIsoWeekKey(item.timelineFrom);
      if (fallbackWeek) {
        perWeek[fallbackWeek] = round2(effort);
      }
      return perWeek;
    }

    const hoursPerDay = effort / businessDays.length;
    for (const day of businessDays) {
      const wk = getIsoWeekKey(day);
      perWeek[wk] = (perWeek[wk] || 0) + hoursPerDay;
    }
    for (const wk of Object.keys(perWeek)) {
      perWeek[wk] = round2(perWeek[wk]);
    }
    return perWeek;
  }

  if (item.dueDate) {
    const wk = getIsoWeekKey(item.dueDate);
    if (wk) {
      perWeek[wk] = round2(effort);
    }
    return perWeek;
  }

  return perWeek;
}

export function calculateWeeklyCapacity({
  members = [],
  items = [],
  ptoEntries = [],
  startDate,
  weekCount = 4,
  doneStatuses,
} = {}) {
  const weeks = generateIsoWeeks(startDate, weekCount);
  const weekKeys = new Set(weeks.map((w) => w.key));

  // Index PTO hours per member per ISO week
  const ptoMap = new Map();
  for (const entry of ptoEntries) {
    if (!entry || !entry.memberId) continue;
    const wk = entry.weekKey || (entry.date ? getIsoWeekKey(entry.date) : null);
    if (!wk || !weekKeys.has(wk)) continue;
    const hours = Number(entry.hours ?? 8);
    if (!Number.isFinite(hours) || hours <= 0) continue;
    const compositeKey = `${String(entry.memberId)}::${wk}`;
    const cur = ptoMap.get(compositeKey) || { hours: 0, entries: [] };
    cur.hours = round2(cur.hours + hours);
    cur.entries.push(entry);
    ptoMap.set(compositeKey, cur);
  }

  // Distribute items across ISO weeks per owner
  const assignmentMap = new Map();
  for (const item of items) {
    if (!item || !item.ownerId) continue;
    const distribution = distributeItemEffort(item, { doneStatuses });
    for (const [wk, hrs] of Object.entries(distribution)) {
      if (!weekKeys.has(wk) || hrs <= 0) continue;
      const compositeKey = `${String(item.ownerId)}::${wk}`;
      if (!assignmentMap.has(compositeKey)) assignmentMap.set(compositeKey, []);
      assignmentMap.get(compositeKey).push({
        itemId: String(item.id),
        itemName: item.name,
        hoursInWeek: round2(hrs),
        totalEffort: round2(Number(item.effortHours) || 0),
        status: item.status || "Working on it",
        priority: item.priority || "Medium",
        timelineFrom: item.timelineFrom || null,
        timelineTo: item.timelineTo || null,
        dueDate: item.dueDate || null,
        locked: Boolean(item.locked),
      });
    }
  }

  let overloadedCells = 0;
  let balancedCells = 0;
  let availableCells = 0;
  let totalAssignedHours = 0;
  let totalAvailableHours = 0;

  const rows = members.map((member) => {
    const memberId = String(member.id);
    const baseHours = Number.isFinite(Number(member.weeklyHours)) && Number(member.weeklyHours) >= 0
      ? Number(member.weeklyHours)
      : 40;

    const cells = {};
    for (const wk of weeks) {
      const compositeKey = `${memberId}::${wk.key}`;
      const ptoInfo = ptoMap.get(compositeKey) || { hours: 0, entries: [] };
      const availableHours = Math.max(0, round2(baseHours - ptoInfo.hours));
      const assignedItems = (assignmentMap.get(compositeKey) || []).sort(
        (a, b) => b.hoursInWeek - a.hoursInWeek
      );
      const assignedHours = round2(
        assignedItems.reduce((sum, it) => sum + it.hoursInWeek, 0)
      );
      const { utilizationPct, status, isFullPto } = classifyUtilization(
        assignedHours,
        availableHours
      );

      if (status === "overloaded") overloadedCells++;
      else if (status === "balanced") balancedCells++;
      else availableCells++;

      totalAssignedHours = round2(totalAssignedHours + assignedHours);
      totalAvailableHours = round2(totalAvailableHours + availableHours);

      cells[wk.key] = {
        weekKey: wk.key,
        baseHours: round2(baseHours),
        ptoHours: round2(ptoInfo.hours),
        ptoEntries: ptoInfo.entries,
        availableHours,
        assignedHours,
        spareHours: Math.max(0, round2(availableHours - assignedHours)),
        overloadHours: Math.max(0, round2(assignedHours - availableHours)),
        utilizationPct,
        status,
        isFullPto,
        items: assignedItems,
      };
    }

    return {
      memberId,
      name: member.name,
      role: member.role || "General",
      initials: member.initials || computeInitials(member.name),
      color: member.color || "#0073EA",
      weeklyHours: round2(baseHours),
      cells,
    };
  });

  const avgUtilizationPct =
    totalAvailableHours > 0
      ? Math.round((totalAssignedHours / totalAvailableHours) * 100)
      : 0;

  return {
    weeks,
    rows,
    summary: {
      totalMembers: rows.length,
      overloadedCells,
      balancedCells,
      availableCells,
      totalAssignedHours,
      totalAvailableHours,
      avgUtilizationPct,
    },
  };
}

export function generateRebalanceSuggestions(matrix, { maxSuggestions = 12 } = {}) {
  const suggestions = [];
  const weekLabelByKey = new Map(matrix.weeks.map((w) => [w.key, w.label]));

  for (const fromRow of matrix.rows) {
    for (const wk of matrix.weeks) {
      const fromCell = fromRow.cells[wk.key];
      if (!fromCell || fromCell.status !== "overloaded") continue;

      const movableItems = fromCell.items.filter((it) => !it.locked && it.hoursInWeek > 0);
      for (const item of movableItems) {
        let bestCandidate = null;

        for (const toRow of matrix.rows) {
          if (toRow.memberId === fromRow.memberId) continue;
          const toCell = toRow.cells[wk.key];
          if (!toCell || toCell.availableHours <= 0) continue;

          const toAssignedAfter = round2(toCell.assignedHours + item.hoursInWeek);
          const toUtilAfter = Math.round((toAssignedAfter / toCell.availableHours) * 100);
          if (toUtilAfter > 95) continue;

          const roleMatch =
            String(fromRow.role || "").toLowerCase() ===
            String(toRow.role || "").toLowerCase();

          let score = 0;
          if (roleMatch) score += 50;
          if (toUtilAfter <= 85) score += 25;
          else score += 10;

          const spareRatio = Math.max(0, (toCell.availableHours - toAssignedAfter) / toCell.availableHours);
          score += Math.round(spareRatio * 20);

          const fromAssignedAfter = Math.max(0, round2(fromCell.assignedHours - item.hoursInWeek));
          const fromUtilAfter =
            fromCell.availableHours > 0
              ? Math.round((fromAssignedAfter / fromCell.availableHours) * 100)
              : fromAssignedAfter > 0
                ? null
                : 0;
          if (fromUtilAfter !== null && fromUtilAfter <= 95) {
            score += 15;
          }

          if (!bestCandidate || score > bestCandidate.score) {
            bestCandidate = {
              id: `rebal-${wk.key}-${item.itemId}-${toRow.memberId}`,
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
              toMemberId: toRow.memberId,
              toMemberName: toRow.name,
              toRole: toRow.role,
              toUtilBefore: toCell.utilizationPct,
              toUtilAfter,
              roleMatch,
              score,
              reason: roleMatch
                ? `Same role (${toRow.role}) with ${toCell.spareHours}h spare capacity in ${wk.key}.`
                : `Cross-functional relief (${toRow.role}) with ${toCell.spareHours}h spare capacity in ${wk.key}.`,
            };
          }
        }

        if (bestCandidate) {
          suggestions.push(bestCandidate);
        }
      }
    }
  }

  suggestions.sort((a, b) => b.score - a.score || b.hoursInWeek - a.hoursInWeek);
  return suggestions.slice(0, maxSuggestions);
}

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportCapacityCsv(matrix) {
  const headers = [
    "Member",
    "Role",
    "Weekly Capacity (h)",
    ...matrix.weeks.flatMap((w) => [
      `${w.key} Assigned (h)`,
      `${w.key} Available (h)`,
      `${w.key} Utilization (%)`,
      `${w.key} Status`,
    ]),
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const row of matrix.rows) {
    const cols = [row.name, row.role, row.weeklyHours];
    for (const wk of matrix.weeks) {
      const cell = row.cells[wk.key];
      cols.push(
        cell.assignedHours,
        cell.availableHours,
        cell.utilizationPct === null ? "INF" : cell.utilizationPct,
        cell.status
      );
    }
    lines.push(cols.map(escapeCsvCell).join(","));
  }

  return lines.join("\r\n") + "\r\n";
}

function computeInitials(name) {
  const parts = String(name || "?").trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
