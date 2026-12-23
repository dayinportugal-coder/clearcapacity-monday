import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";

const CLIENT_SECRET = "test-client-secret";
const SIGNING_SECRET = "test-signing-secret";

function signViewToken(payload = {}) {
  return jwt.sign(
    {
      accountId: "acc-1",
      userId: "user-1",
      shortLivedToken: "slt-test",
      subscription: { plan_id: "pro", is_trial: false },
      ...payload,
    },
    CLIENT_SECRET,
    { expiresIn: "1h" }
  );
}

function signWebhookToken(payload = {}) {
  return jwt.sign({ accountId: "acc-1", ...payload }, SIGNING_SECRET, { expiresIn: "1h" });
}

describe("Express HTTP, JWT & lifecycle routes", () => {
  let server;
  let baseUrl;
  let reassignedCalls = [];

  const mockMondayApi = {
    async getBoardWorkload(_token, boardId) {
      return {
        id: String(boardId),
        name: "Q1 Product Delivery",
        columns: [
          { id: "person", title: "Owner", type: "people" },
          { id: "numbers", title: "Effort (h)", type: "numbers" },
          { id: "timeline", title: "Timeline", type: "timeline" },
          { id: "status", title: "Status", type: "status" },
        ],
        members: [
          { id: "101", name: "Ines Ferreira", role: "Engineering", weeklyHours: 40 },
          { id: "102", name: "Tiago Mendes", role: "Engineering", weeklyHours: 40 },
          { id: "103", name: "Sofia Alves", role: "Design", weeklyHours: 40 },
          { id: "104", name: "Rui Gomes", role: "Design", weeklyHours: 40 },
          { id: "105", name: "Marta Lima", role: "Ops", weeklyHours: 40 },
          { id: "106", name: "Joao Pinto", role: "Ops", weeklyHours: 40 },
        ],
        items: [
          {
            id: "item-1",
            name: "Checkout API",
            ownerId: "101",
            effortHours: 36,
            timelineFrom: "2027-01-04",
            timelineTo: "2027-01-08",
            status: "Working on it",
          },
          {
            id: "item-2",
            name: "OAuth Scopes",
            ownerId: "101",
            effortHours: 12,
            dueDate: "2027-01-07",
            status: "Working on it",
          },
          {
            id: "item-3",
            name: "Caching Layer",
            ownerId: "102",
            effortHours: 16,
            dueDate: "2027-01-06",
            status: "Working on it",
          },
        ],
      };
    },
    async reassignItemOwner(_token, params) {
      reassignedCalls.push(params);
      return { id: params.itemId, name: "OAuth Scopes" };
    },
  };

  before(async () => {
    const { app } = createApp({
      config: {
        clientSecret: CLIENT_SECRET,
        signingSecret: SIGNING_SECRET,
        useInMemoryStorage: true,
        enforceSubscription: true,
        logLevel: "silent",
      },
      mondayApi: mockMondayApi,
    });
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("GET /health returns 200 ok", async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.app, "ClearCapacity");
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await fetch(`${baseUrl}/api/boards/500/capacity`);
    assert.equal(res.status, 401);
  });

  it("computes capacity matrix & rebalance suggestions for authenticated board", async () => {
    const token = signViewToken();
    const res = await fetch(`${baseUrl}/api/boards/500/capacity?startDate=2027-01-04&weekCount=4`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.matrix.rows.length, 6);
    assert.equal(body.matrix.rows[0].cells["2027-W01"].status, "overloaded");
    assert.ok(body.suggestions.length >= 1);
    assert.equal(body.suggestions[0].toMemberId, "102");
  });

  it("enforces Free plan 5-member cap and 1-board quota", async () => {
    const freeToken = signViewToken({
      accountId: "acc-free",
      subscription: { plan_id: "free", is_trial: false },
    });
    const res1 = await fetch(`${baseUrl}/api/boards/901/capacity?startDate=2027-01-04`, {
      headers: { Authorization: `Bearer ${freeToken}` },
    });
    assert.equal(res1.status, 200);
    const body1 = await res1.json();
    assert.equal(body1.matrix.rows.length, 5);
    assert.equal(body1.quota.members.hiddenCount, 1);

    // Second board blocked on Free plan
    const res2 = await fetch(`${baseUrl}/api/boards/902/capacity?startDate=2027-01-04`, {
      headers: { Authorization: `Bearer ${freeToken}` },
    });
    assert.equal(res2.status, 402);
  });

  it("persists member weekly hours and PTO entries and recalculates capacity", async () => {
    const token = signViewToken({ accountId: "acc-settings" });

    const putRes = await fetch(`${baseUrl}/api/boards/600/settings/members/102`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ weeklyHours: 32, role: "Engineering" }),
    });
    assert.equal(putRes.status, 200);

    const ptoRes = await fetch(`${baseUrl}/api/boards/600/settings/pto`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ memberId: "102", date: "2027-01-05", hours: 8, reason: "Dentist" }),
    });
    assert.equal(ptoRes.status, 201);
    const { entry } = await ptoRes.json();

    const capRes = await fetch(`${baseUrl}/api/boards/600/capacity?startDate=2027-01-04&weekCount=1`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const capBody = await capRes.json();
    const tiagoCell = capBody.matrix.rows.find((r) => r.memberId === "102").cells["2027-W01"];
    assert.equal(tiagoCell.baseHours, 32);
    assert.equal(tiagoCell.ptoHours, 8);
    assert.equal(tiagoCell.availableHours, 24);

    const delRes = await fetch(`${baseUrl}/api/boards/600/settings/pto/${entry.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(delRes.status, 200);
  });

  it("executes 1-click rebalance and exports CSV", async () => {
    const token = signViewToken({ accountId: "acc-rebal" });
    const rebalRes = await fetch(`${baseUrl}/api/boards/700/rebalance`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ itemId: "item-2", toMemberId: "102" }),
    });
    assert.equal(rebalRes.status, 200);
    assert.equal(reassignedCalls.length, 1);
    assert.equal(reassignedCalls[0].newPersonId, "102");

    const csvRes = await fetch(`${baseUrl}/api/boards/700/export.csv?startDate=2027-01-04&weekCount=2`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get("content-type"), /text\/csv/);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes("Ines Ferreira"));
    assert.ok(csvText.includes("2027-W01 Utilization (%)"));
  });

  it("accepts signed lifecycle webhooks", async () => {
    const token = signWebhookToken();
    const res = await fetch(`${baseUrl}/lifecycle`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "app_subscription_created",
        data: { account_id: 123, subscription: { plan_id: "pro", is_trial: false } },
      }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.received, true);
    assert.equal(body.type, "app_subscription_created");
  });
});
