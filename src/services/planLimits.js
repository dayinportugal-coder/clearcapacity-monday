export const PLANS = {
  free: {
    id: "free",
    name: "Free",
    priceEur: 0,
    maxMembers: 5,
    maxBoards: 1,
    ptoCalendars: false,
    csvExport: true,
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceEur: 19,
    maxMembers: 25,
    maxBoards: Infinity,
    ptoCalendars: true,
    csvExport: true,
  },
  business: {
    id: "business",
    name: "Business",
    priceEur: 49,
    maxMembers: Infinity,
    maxBoards: Infinity,
    ptoCalendars: true,
    csvExport: true,
  },
};

export function resolvePlan(subscription, enforceSubscription = true) {
  if (!enforceSubscription) {
    return {
      ...PLANS.business,
      enforced: false,
      rawPlanId: subscription?.plan_id || "business",
    };
  }

  const rawId = String(subscription?.plan_id || "free").toLowerCase().trim();
  if (rawId.includes("business") || rawId.includes("enterprise") || rawId.includes("unlimited")) {
    return { ...PLANS.business, enforced: true, rawPlanId: rawId };
  }
  if (rawId.includes("pro") || rawId.includes("team") || rawId.includes("standard")) {
    return { ...PLANS.pro, enforced: true, rawPlanId: rawId };
  }
  if (subscription?.is_trial) {
    return { ...PLANS.pro, enforced: true, isTrial: true, rawPlanId: rawId || "trial" };
  }
  return { ...PLANS.free, enforced: true, rawPlanId: rawId || "free" };
}

export function checkMemberQuota({ memberCount, plan }) {
  const limit = plan.maxMembers;
  const allowed = memberCount <= limit;
  const visibleCount = Number.isFinite(limit) ? Math.min(memberCount, limit) : memberCount;
  const hiddenCount = Math.max(0, memberCount - visibleCount);

  return {
    allowed,
    planId: plan.id,
    planName: plan.name,
    priceEur: plan.priceEur,
    memberCount,
    maxMembers: Number.isFinite(limit) ? limit : null,
    visibleCount,
    hiddenCount,
    remaining: Number.isFinite(limit) ? Math.max(0, limit - memberCount) : null,
    message: allowed
      ? null
      : `Your ${plan.name} plan supports up to ${limit} team members. Showing ${visibleCount} of ${memberCount} members. Upgrade to Pro (€19/month, up to 25 members) or Business (€49/month, unlimited members & PTO calendars).`,
  };
}

export function checkBoardQuota({ activeBoardIds = [], boardId, plan }) {
  const limit = plan.maxBoards;
  const normalized = new Set(activeBoardIds.map(String));
  const alreadyTracked = normalized.has(String(boardId));
  const projectedCount = alreadyTracked ? normalized.size : normalized.size + 1;
  const allowed = projectedCount <= limit;

  return {
    allowed,
    planId: plan.id,
    planName: plan.name,
    boardCount: normalized.size,
    maxBoards: Number.isFinite(limit) ? limit : null,
    message: allowed
      ? null
      : `Your ${plan.name} plan is limited to ${limit} board. Upgrade to Pro (€19/month) or Business (€49/month) for unlimited boards.`,
  };
}
