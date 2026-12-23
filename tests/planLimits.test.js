import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PLANS,
  checkBoardQuota,
  checkMemberQuota,
  resolvePlan,
} from "../src/services/planLimits.js";

describe("planLimits — Free / Pro €19 / Business €49", () => {
  it("resolves Free, Pro, Business, and trial subscriptions", () => {
    assert.equal(resolvePlan({ plan_id: "free" }).id, "free");
    assert.equal(resolvePlan({ plan_id: "pro_monthly" }).id, "pro");
    assert.equal(resolvePlan({ plan_id: "pro_monthly" }).priceEur, 19);
    assert.equal(resolvePlan({ plan_id: "business_annual" }).id, "business");
    assert.equal(resolvePlan({ plan_id: "business_annual" }).priceEur, 49);
    assert.equal(resolvePlan({ plan_id: "free", is_trial: true }).id, "pro");
  });

  it("enforces member quota on Free (5) and Pro (25) with euro upgrade messages", () => {
    const freeOk = checkMemberQuota({ memberCount: 5, plan: PLANS.free });
    assert.equal(freeOk.allowed, true);
    assert.equal(freeOk.hiddenCount, 0);

    const freeOver = checkMemberQuota({ memberCount: 8, plan: PLANS.free });
    assert.equal(freeOver.allowed, false);
    assert.equal(freeOver.visibleCount, 5);
    assert.equal(freeOver.hiddenCount, 3);
    assert.match(freeOver.message, /€19\/month/);
    assert.match(freeOver.message, /€49\/month/);

    const proOk = checkMemberQuota({ memberCount: 25, plan: PLANS.pro });
    assert.equal(proOk.allowed, true);

    const bizOk = checkMemberQuota({ memberCount: 150, plan: PLANS.business });
    assert.equal(bizOk.allowed, true);
    assert.equal(bizOk.maxMembers, null);
  });

  it("enforces 1-board quota on Free and unlimited boards on Pro/Business", () => {
    const first = checkBoardQuota({ activeBoardIds: [], boardId: "101", plan: PLANS.free });
    assert.equal(first.allowed, true);

    const same = checkBoardQuota({ activeBoardIds: ["101"], boardId: "101", plan: PLANS.free });
    assert.equal(same.allowed, true);

    const second = checkBoardQuota({ activeBoardIds: ["101"], boardId: "202", plan: PLANS.free });
    assert.equal(second.allowed, false);
    assert.match(second.message, /€19\/month/);

    const proSecond = checkBoardQuota({ activeBoardIds: ["101"], boardId: "202", plan: PLANS.pro });
    assert.equal(proSecond.allowed, true);
  });
});
