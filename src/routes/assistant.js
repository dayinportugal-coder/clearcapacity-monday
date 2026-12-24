import { Router } from "express";
import { calculateWeeklyCapacity } from "../services/capacityEngine.js";
import { resolvePlan } from "../services/planLimits.js";
import { loadBoardSettings } from "./settings.js";
import {
  answerCapacityQuery,
  buildSmartRebalancePlan,
  handleSidekickSkill,
} from "../services/assistant.js";

function mergeMembersWithOverrides(boardMembers, memberOverrides = {}) {
  const byId = new Map();
  for (const m of boardMembers || []) {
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

export function createAssistantRouter({ config, auth, resolveStorage, mondayApi }) {
  const router = Router();

  async function resolveWorkloadContext(req) {
    const body = req.body || {};
    const boardId = body.boardId ? String(body.boardId) : req.query.boardId ? String(req.query.boardId) : null;
    const startDate =
      typeof body.startDate === "string" && body.startDate.trim()
        ? body.startDate.trim()
        : new Date().toISOString().slice(0, 10);
    const weekCount = Math.min(8, Math.max(1, Number(body.weekCount || 4)));

    // Allow inline matrix or inline members/items for Sidekick previews & stateless evaluation
    if (body.matrix && Array.isArray(body.matrix.rows) && Array.isArray(body.matrix.weeks)) {
      return {
        boardName: body.boardName || "Board",
        matrix: body.matrix,
        members: Array.isArray(body.members) ? body.members : [],
        items: Array.isArray(body.items) ? body.items : [],
        ptoEntries: Array.isArray(body.ptoEntries) ? body.ptoEntries : [],
        startDate,
        weekCount,
        doneStatuses: body.doneStatuses,
      };
    }

    if (Array.isArray(body.members) && Array.isArray(body.items)) {
      const matrix = calculateWeeklyCapacity({
        members: body.members,
        items: body.items,
        ptoEntries: Array.isArray(body.ptoEntries) ? body.ptoEntries : [],
        startDate,
        weekCount,
        doneStatuses: body.doneStatuses,
      });
      return {
        boardName: body.boardName || "Board",
        matrix,
        members: body.members,
        items: body.items,
        ptoEntries: Array.isArray(body.ptoEntries) ? body.ptoEntries : [],
        startDate,
        weekCount,
        doneStatuses: body.doneStatuses,
      };
    }

    if (!boardId) {
      const err = new Error("Provide boardId or inline members/items/matrix payload.");
      err.status = 400;
      err.code = "missing_workload_context";
      throw err;
    }

    const storage = resolveStorage(req.mondayAuth);
    const plan = resolvePlan(req.mondayAuth.subscription, config.enforceSubscription);
    const settings = await loadBoardSettings(storage, boardId);
    const workload = await mondayApi.getBoardWorkload(
      req.mondayAuth.shortLivedToken,
      boardId,
      settings.columnMapping
    );

    const allMembers = mergeMembersWithOverrides(workload.members, settings.members);
    const visibleMembers = Number.isFinite(plan.maxMembers)
      ? allMembers.slice(0, plan.maxMembers)
      : allMembers;

    const matrix = calculateWeeklyCapacity({
      members: visibleMembers,
      items: workload.items,
      ptoEntries: settings.ptoEntries,
      startDate,
      weekCount,
      doneStatuses: settings.columnMapping.doneStatuses,
    });

    return {
      boardName: workload.name || `Board ${boardId}`,
      matrix,
      members: visibleMembers,
      items: workload.items,
      ptoEntries: settings.ptoEntries,
      startDate,
      weekCount,
      doneStatuses: settings.columnMapping.doneStatuses,
    };
  }

  router.post("/api/assistant/query", auth.verifyViewSession, async (req, res, next) => {
    try {
      const prompt = String(req.body?.prompt || "").trim();
      if (!prompt) {
        return res.status(400).json({
          error: "missing_prompt",
          message: "prompt is required.",
        });
      }
      const ctx = await resolveWorkloadContext(req);
      const response = answerCapacityQuery({ prompt, ...ctx });
      return res.status(200).json({
        boardName: ctx.boardName,
        ...response,
      });
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: err.code || "bad_request", message: err.message });
      }
      return next(err);
    }
  });

  router.post("/api/assistant/rebalance", auth.verifyViewSession, async (req, res, next) => {
    try {
      const ctx = await resolveWorkloadContext(req);
      const overloadThreshold = Number(req.body?.overloadThreshold ?? 100);
      const underutilizedThreshold = Number(req.body?.underutilizedThreshold ?? 65);
      const maxProposals = Math.min(25, Math.max(1, Number(req.body?.maxProposals ?? 12)));

      const plan = buildSmartRebalancePlan({
        matrix: ctx.matrix,
        overloadThreshold,
        underutilizedThreshold,
        maxProposals,
      });

      return res.status(200).json({
        boardName: ctx.boardName,
        ...plan,
      });
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: err.code || "bad_request", message: err.message });
      }
      return next(err);
    }
  });

  router.post("/api/assistant/sidekick", auth.verifyViewSession, async (req, res, next) => {
    try {
      const ctx = await resolveWorkloadContext(req);
      const response = handleSidekickSkill({
        action: req.body?.action,
        prompt: req.body?.prompt,
        input: req.body?.input || {},
        ...ctx,
      });
      return res.status(200).json(response);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: err.code || "bad_request", message: err.message });
      }
      return next(err);
    }
  });

  return router;
}
