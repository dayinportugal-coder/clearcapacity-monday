import { Router } from "express";
import {
  calculateWeeklyCapacity,
  exportCapacityCsv,
  generateRebalanceSuggestions,
} from "../services/capacityEngine.js";
import { checkBoardQuota, checkMemberQuota, resolvePlan } from "../services/planLimits.js";
import { trackedBoardsKey } from "../services/storage.js";
import { loadBoardSettings } from "./settings.js";

function mergeMembersWithOverrides(boardMembers, memberOverrides) {
  const byId = new Map();
  for (const m of boardMembers) {
    const id = String(m.id);
    const ov = memberOverrides[id] || {};
    byId.set(id, {
      id,
      name: ov.name || m.name,
      role: ov.role || m.role || "Team Member",
      weeklyHours: ov.weeklyHours !== undefined ? Number(ov.weeklyHours) : Number(m.weeklyHours ?? 40),
      color: m.color || "#0073EA",
    });
  }
  return Array.from(byId.values());
}

export function createCapacityRouter({ config, auth, resolveStorage, mondayApi }) {
  const router = Router();

  async function computeBoardPayload(req) {
    const boardId = String(req.params.boardId);
    const storage = resolveStorage(req.mondayAuth);
    const plan = resolvePlan(req.mondayAuth.subscription, config.enforceSubscription);

    const trackedBoards = (await storage.getJson(trackedBoardsKey())) || [];
    const boardQuota = checkBoardQuota({ activeBoardIds: trackedBoards, boardId, plan });
    if (!boardQuota.allowed) {
      return { status: 402, body: { error: "board_quota_exceeded", quota: boardQuota, plan } };
    }
    if (!trackedBoards.includes(boardId)) {
      await storage.setJson(trackedBoardsKey(), [...trackedBoards, boardId]);
    }

    const settings = await loadBoardSettings(storage, boardId);
    const workload = await mondayApi.getBoardWorkload(
      req.mondayAuth.shortLivedToken,
      boardId,
      settings.columnMapping
    );

    const allMembers = mergeMembersWithOverrides(workload.members, settings.members);
    const memberQuota = checkMemberQuota({ memberCount: allMembers.length, plan });
    const visibleMembers = Number.isFinite(plan.maxMembers)
      ? allMembers.slice(0, plan.maxMembers)
      : allMembers;

    const startDate =
      typeof req.query.startDate === "string" && req.query.startDate.trim()
        ? req.query.startDate.trim()
        : new Date().toISOString().slice(0, 10);
    const weekCount = Math.min(8, Math.max(1, Number(req.query.weekCount || 4)));

    const matrix = calculateWeeklyCapacity({
      members: visibleMembers,
      items: workload.items,
      ptoEntries: settings.ptoEntries,
      startDate,
      weekCount,
      doneStatuses: settings.columnMapping.doneStatuses,
    });
    const suggestions = generateRebalanceSuggestions(matrix);

    return {
      status: 200,
      body: {
        board: { id: workload.id, name: workload.name, columns: workload.columns },
        plan,
        quota: { members: memberQuota, boards: boardQuota },
        matrix,
        suggestions,
        settings,
      },
    };
  }

  router.get("/api/boards/:boardId/capacity", auth.verifyViewSession, async (req, res, next) => {
    try {
      const result = await computeBoardPayload(req);
      return res.status(result.status).json(result.body);
    } catch (err) {
      return next(err);
    }
  });

  router.post("/api/boards/:boardId/rebalance", auth.verifyViewSession, async (req, res, next) => {
    try {
      const boardId = String(req.params.boardId);
      const itemId = String(req.body?.itemId || "").trim();
      const toMemberId = String(req.body?.toMemberId || "").trim();
      if (!itemId || !toMemberId) {
        return res.status(400).json({
          error: "invalid_rebalance_request",
          message: "itemId and toMemberId are required.",
        });
      }

      const storage = resolveStorage(req.mondayAuth);
      const settings = await loadBoardSettings(storage, boardId);

      const updated = await mondayApi.reassignItemOwner(req.mondayAuth.shortLivedToken, {
        boardId,
        itemId,
        ownerColumnId: settings.columnMapping.ownerColumnId,
        newPersonId: toMemberId,
      });

      return res.status(200).json({
        reassigned: true,
        boardId,
        itemId,
        toMemberId,
        item: updated,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get("/api/boards/:boardId/export.csv", auth.verifyViewSession, async (req, res, next) => {
    try {
      const result = await computeBoardPayload(req);
      if (result.status !== 200) {
        return res.status(result.status).json(result.body);
      }
      const csv = exportCapacityCsv(result.body.matrix);
      const safeBoardId = String(req.params.boardId).replace(/[^a-zA-Z0-9_-]/g, "");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="clearcapacity-board-${safeBoardId || "export"}.csv"`
      );
      return res.status(200).send(csv);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
