import crypto from "node:crypto";
import { Router } from "express";
import { defaultBoardSettings, settingsKey } from "../services/storage.js";
import { parseUtcDate } from "../services/capacityEngine.js";
import { resolvePlan } from "../services/planLimits.js";

export async function loadBoardSettings(storage, boardId) {
  const saved = await storage.getJson(settingsKey(boardId));
  const defaults = defaultBoardSettings();
  if (!saved) return defaults;
  return {
    members: { ...(saved.members || {}) },
    ptoEntries: Array.isArray(saved.ptoEntries) ? saved.ptoEntries : [],
    columnMapping: { ...defaults.columnMapping, ...(saved.columnMapping || {}) },
  };
}

export function createSettingsRouter({ config, auth, resolveStorage }) {
  const router = Router();

  router.get("/api/boards/:boardId/settings", auth.verifyViewSession, async (req, res, next) => {
    try {
      const storage = resolveStorage(req.mondayAuth);
      const settings = await loadBoardSettings(storage, req.params.boardId);
      const plan = resolvePlan(req.mondayAuth.subscription, config.enforceSubscription);
      return res.json({ boardId: String(req.params.boardId), plan, settings });
    } catch (err) {
      return next(err);
    }
  });

  router.put(
    "/api/boards/:boardId/settings/members/:memberId",
    auth.verifyViewSession,
    async (req, res, next) => {
      try {
        const weeklyHours = Number(req.body?.weeklyHours);
        if (!Number.isFinite(weeklyHours) || weeklyHours < 0 || weeklyHours > 168) {
          return res.status(400).json({
            error: "invalid_weekly_hours",
            message: "weeklyHours must be a number between 0 and 168.",
          });
        }

        const storage = resolveStorage(req.mondayAuth);
        const settings = await loadBoardSettings(storage, req.params.boardId);
        const memberId = String(req.params.memberId);
        const existing = settings.members[memberId] || {};

        settings.members[memberId] = {
          ...existing,
          weeklyHours,
          ...(req.body?.role ? { role: String(req.body.role).trim().slice(0, 64) } : {}),
          ...(req.body?.name ? { name: String(req.body.name).trim().slice(0, 120) } : {}),
        };

        await storage.setJson(settingsKey(req.params.boardId), settings);
        return res.json({ memberId, member: settings.members[memberId] });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post("/api/boards/:boardId/settings/pto", auth.verifyViewSession, async (req, res, next) => {
    try {
      const memberId = String(req.body?.memberId || "").trim();
      const date = String(req.body?.date || "").trim();
      const hours = Number(req.body?.hours ?? 8);
      const reason = String(req.body?.reason || "PTO").trim().slice(0, 80);

      if (!memberId) {
        return res.status(400).json({ error: "invalid_member", message: "memberId is required." });
      }
      if (!parseUtcDate(date)) {
        return res.status(400).json({ error: "invalid_date", message: "date must be YYYY-MM-DD." });
      }
      if (!Number.isFinite(hours) || hours <= 0 || hours > 40) {
        return res.status(400).json({
          error: "invalid_hours",
          message: "hours must be between 1 and 40.",
        });
      }

      const storage = resolveStorage(req.mondayAuth);
      const settings = await loadBoardSettings(storage, req.params.boardId);
      const entry = {
        id: `pto-${crypto.randomBytes(4).toString("hex")}`,
        memberId,
        date,
        hours,
        reason,
      };
      settings.ptoEntries.push(entry);
      await storage.setJson(settingsKey(req.params.boardId), settings);
      return res.status(201).json({ entry });
    } catch (err) {
      return next(err);
    }
  });

  router.delete(
    "/api/boards/:boardId/settings/pto/:ptoId",
    auth.verifyViewSession,
    async (req, res, next) => {
      try {
        const storage = resolveStorage(req.mondayAuth);
        const settings = await loadBoardSettings(storage, req.params.boardId);
        const before = settings.ptoEntries.length;
        settings.ptoEntries = settings.ptoEntries.filter(
          (e) => String(e.id) !== String(req.params.ptoId)
        );
        if (settings.ptoEntries.length === before) {
          return res.status(404).json({ error: "not_found", message: "PTO entry not found." });
        }
        await storage.setJson(settingsKey(req.params.boardId), settings);
        return res.json({ deleted: true, id: String(req.params.ptoId) });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.put(
    "/api/boards/:boardId/settings/columns",
    auth.verifyViewSession,
    async (req, res, next) => {
      try {
        const storage = resolveStorage(req.mondayAuth);
        const settings = await loadBoardSettings(storage, req.params.boardId);
        const allowed = [
          "ownerColumnId",
          "effortColumnId",
          "timelineColumnId",
          "dueDateColumnId",
          "statusColumnId",
          "doneStatuses",
        ];
        for (const key of allowed) {
          if (req.body?.[key] !== undefined) {
            settings.columnMapping[key] = req.body[key];
          }
        }
        await storage.setJson(settingsKey(req.params.boardId), settings);
        return res.json({ columnMapping: settings.columnMapping });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
